import shutil

import pytest


@pytest.fixture(scope="session")
def spark():
    pytest.importorskip("pyspark")
    if shutil.which("java") is None:
        pytest.skip("java is not installed")
    from pipeline.ml.spark import create_session

    session = create_session("tests")
    yield session
    session.stop()
