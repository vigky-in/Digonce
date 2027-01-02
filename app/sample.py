"""Sample mode: the public website's requests see a fixed day and a private copy of the sample jobs."""
from contextvars import ContextVar
from datetime import date

# The day the sample jobs are planned from. Fixed, so they never expire.
PLANNING_DAY = date(2027, 1, 1)
on = ContextVar("sample", default=False)


def planning_day(today):
    """The sample's fixed day on the website, or the real one everywhere else."""
    return PLANNING_DAY if on.get() else today
