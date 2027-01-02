from datetime import date, timedelta
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.sample import planning_day


class NewJob(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    road_id: int = Field(ge=1, le=2**63 - 1)
    dept: Literal["Corporation", "Metrowater", "Electricity", "Gas", "Telecom"]
    kind: Literal["dig", "lay"]
    start_date: date
    days: int = Field(ge=1, le=365)
    from_m: int = Field(ge=0)
    to_m: int
    emergency: bool = False
    finish_by: date | None = None

    @field_validator("start_date", "finish_by", mode="before")
    @classmethod
    def calendar_date(cls, value):
        if value is None or isinstance(value, date):
            return value
        if not isinstance(value, str) or len(value) != 10 or value[4] != "-" or value[7] != "-":
            raise ValueError("Use YYYY-MM-DD")
        return date.fromisoformat(value)

    @model_validator(mode="after")
    def check(self):
        if self.to_m <= self.from_m:
            raise ValueError("The end metre must be greater than the start metre")
        if self.start_date < planning_day(date.today()):
            raise ValueError("The start date is in the past")
        # Leave room for the scheduler to move seven year-long jobs.
        if self.start_date > date.max - timedelta(days=7 * 365):
            raise ValueError("Start date is too late to schedule")
        if self.finish_by and self.finish_by < self.start_date:
            raise ValueError("The finish-by date is before the start date")
        return self
