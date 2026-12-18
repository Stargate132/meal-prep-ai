
import requests

url = "https://health-infobase.canada.ca/api/cnf/query"

query = """
SELECT *
FROM nutrient_name
WHERE Nutrient_Code IN ('203', '204', '205', '208')
"""

response = requests.get(
    url,
    params={"q": query},
    timeout=30
)

print("Status:", response.status_code)
print(response.text)

