from abc import ABC, abstractmethod
from collections.abc import Iterator
from datetime import datetime

from ..models import Profile


class Connector(ABC):
    key: str
    name: str
    url: str
    supports_incremental = True

    @abstractmethod
    def extract(self, since: datetime | None) -> Iterator[dict]:
        ...

    @abstractmethod
    def transform(self, raw: dict) -> Profile:
        ...

    def close(self):
        pass
