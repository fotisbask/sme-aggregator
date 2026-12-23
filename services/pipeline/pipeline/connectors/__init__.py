from .freelancemarket import FreelanceMarketConnector
from .smehub import SmeHubConnector
from .startupnest import StartupNestConnector

CONNECTORS = {
    connector.key: connector
    for connector in (SmeHubConnector, StartupNestConnector, FreelanceMarketConnector)
}


def get_connector(key, **options):
    try:
        return CONNECTORS[key](**options)
    except KeyError:
        raise ValueError(f"unknown source {key!r}, expected one of {', '.join(CONNECTORS)}") from None
