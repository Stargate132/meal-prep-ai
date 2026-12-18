
from typing import Literal
from pydantic import BaseModel, Field


class Ingredient(BaseModel):
    name: str
    quantity_g: float = Field(gt=0)
    state: Literal["raw", "dry"]
    notes: str = ""


class Storage(BaseModel):
    fridge_days: int = Field(ge=0, le=4)
    freezer_months: int = Field(ge=0, le=12)


class Recipe(BaseModel):
    name: str
    description: str
    servings: int = Field(gt=0)
    preparation_minutes: int = Field(ge=0)
    cooking_minutes: int = Field(ge=0)

    ingredients: list[Ingredient]
    instructions: list[str]

    storage: Storage
