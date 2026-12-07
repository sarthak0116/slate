import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from slate.api.auth import Principal, current_user

router = APIRouter()


class Me(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    id: uuid.UUID
    email: str | None
    is_anonymous: bool


@router.get("/me", response_model=Me)
def me(principal: Principal = Depends(current_user)) -> Me:
    return Me(id=principal.id, email=principal.email, is_anonymous=principal.is_anonymous)
