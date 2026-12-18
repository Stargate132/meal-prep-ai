"""Lance Meal Prep AI sans console, depuis les raccourcis Windows."""
import logging
from logging.handlers import RotatingFileHandler
import os
from pathlib import Path
import sys
from threading import Thread
import time
from urllib.request import urlopen
import webbrowser


ROOT = Path(__file__).resolve().parent
URL = "http://127.0.0.1:8000/"


def ready():
    try:
        with urlopen(URL, timeout=1) as response:
            return b"Meal Prep AI" in response.read(1024)
    except OSError:
        return False


def open_app():
    for _ in range(60):
        if ready():
            webbrowser.open(URL)
            return
        time.sleep(0.5)
    logging.error("Le serveur ne répond pas après le démarrage.")


if __name__ == "__main__":
    os.chdir(ROOT)
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[RotatingFileHandler("meal-prep.log", maxBytes=500000,
                                      backupCount=1, encoding="utf-8")],
    )
    try:
        import uvicorn

        running = ready()
        if "--open" in sys.argv:
            Thread(target=open_app).start()
        if not running:
            uvicorn.run("main:app", host="127.0.0.1", port=8000,
                        log_config=None, access_log=False)
    except Exception:
        logging.exception("Échec du démarrage de Meal Prep AI")
