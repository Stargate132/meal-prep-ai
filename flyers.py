"""Offres régionales Flipp. Les codes servent au classement uniquement."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import re
import requests
from recipe_inspiration import words
from web_recipes import compatible

STORES = {
    "maxi-8939": ("Maxi", "G6V6W8"),
    "superc-633": ("Super C", "G6V9X7"),
    "metro-190": ("Metro", "G6V6C5"),
    "iga-veilleux": ("IGA", "G6V6C7"),
    "walmart-3148": ("Walmart", "G6V6Y8"),
}
PROTEINS = {841, 4996, 815, 3182, 1931, 3404}
RULES = {
    841: r"poitrines? (?:desossees? )?de poulet",
    4996: r"boeuf hache extra maigre",
    815: r"dinde hachee",
    3182: r"filets? de saumon (?:de l )?atlantique",
    1931: r"filets? de porc",
    3404: r"tofu (?:extra )?ferme",
    2417: r"pommes? de terre",
    2401: r"oignons?(?! verts?)",
    2484: r"poivrons? rouges?",
    2380: r"carottes?",
    2374: r"(?:couronnes? de )?brocolis?",
    2385: r"choux? fleurs?",
    2225: r"courgettes?",
    2399: r"champignons? (?:entiers? )?blancs?",
    1990: r"asperges?",
    1697: r"pommes? (?:cortland|empire|gala|mcintosh|spartan|fuji)",
}
_cache = {}


def codes(name):
    title = words(name.split("|")[0])
    if re.search(r"\b(?:pane|fume|marine|assaisonne|farci|cuit|grille|prepare|instantane|frit|sauce|puree|charcuterie|tranche|style|saveur|delicatessen)", title):
        return []
    return [code for code, pattern in RULES.items()
            if re.search(r"(?:^| ou )" + pattern + r"\b", title)]


def fetch(path, postal):
    response = requests.get("https://backflipp.wishabi.com/flipp/" + path,
                            params={"postal_code": postal, "locale": "fr-ca"}, timeout=(2, 4))
    response.raise_for_status()
    return response.json()


def active(record, now):
    try:
        start = datetime.fromisoformat(record["valid_from"])
        end = datetime.fromisoformat(record["valid_to"])
        if start <= now <= end:
            return end
    except (KeyError, ValueError, TypeError):
        return None


def read_store(store_id, refresh):
    store, postal = STORES[store_id]
    now = datetime.now(timezone.utc)
    cached = _cache.get(store_id)
    if cached and not refresh and 0 <= (now - cached[0]).total_seconds() < 1800:
        return [offer for end, offer in cached[1] if end >= now], []
    offers = {}
    found = failed = False
    errors = (requests.RequestException, ValueError, KeyError, TypeError, AttributeError)
    try:
        for flyer in fetch("flyers", postal)["flyers"]:
            end = active(flyer, now)
            if not end or flyer.get("merchant") != store or "Groceries" not in flyer.get("categories", []):
                continue
            try:
                fid = int(flyer["id"])
                for item in fetch(f"flyers/{fid}", postal)["items"]:
                    until = active(item, now)
                    name = item.get("name") or ""
                    price = str(item.get("price"))
                    if not until or item.get("flyer_id") != fid or not re.fullmatch(r"\d+(?:\.\d{1,2})?", price):
                        continue
                    matches = codes(name)
                    if not matches or float(price) <= 0:
                        continue
                    iid = int(item["id"])
                    image = item.get("cutout_image_url") or ""
                    url = re.sub("^http:", "https:", image) if re.fullmatch(
                        r"https?://f\.wishabi\.net/page_items/[\w./-]+", image) else None
                    deadline = min(end, until)
                    offers[iid] = (deadline, fid, dict(id=iid, store=store, store_id=store_id, codes=matches,
                        name=name.split("|")[0].strip(), price=float(price), url=url, unit="",
                        until=deadline.date().isoformat()))
                found = True
            except errors:
                failed = True
    except errors:
        failed = True

    def enrich(row):
        deadline, fid, offer = row
        try:
            detail = fetch(f"items/{offer['id']}", postal)["item"]
            if detail["id"] == offer["id"] and detail["flyer_id"] == fid:
                unit = detail.get("price_text")
                if not detail.get("pre_price_text") and isinstance(unit, str) and len(unit) <= 24:
                    offer["unit"] = unit
                if PROTEINS.intersection(offer["codes"]):
                    description = words(detail.get("description") or "")
                    if re.search(r"\b(?:pane|fume|marine|assaisonne|avec os|avec peau|cuit)", description):
                        return None
        except errors:
            pass
        return deadline, offer

    with ThreadPoolExecutor(max_workers=3) as pool:
        rows = [row for row in pool.map(enrich, offers.values()) if row]
    if found and not failed:
        _cache[store_id] = (now, rows)
    elif refresh:
        _cache.pop(store_id, None)
    return [offer for _, offer in rows], [store] if failed or not found else []


def current(profile, refresh=False):
    ids = list(dict.fromkeys(s for s in profile.get("shopping", {}).get("store_ids", []) if s in STORES))
    result = {"offers": [], "unavailable": []}
    if ids:
        with ThreadPoolExecutor(max_workers=2) as pool:
            for offers, unavailable in pool.map(lambda s: read_store(s, refresh), ids):
                result["unavailable"].extend(unavailable)
                result["offers"].extend(o for o in offers if compatible(profile, [o["name"]]))
    return result
