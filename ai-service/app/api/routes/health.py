from datetime import datetime, timezone
from importlib import metadata
from fastapi import APIRouter

from app.core.config import get_settings
from app.schemas.health import CapabilitiesStatus, HealthResponse, LibraryReadiness

router = APIRouter(tags=["Health"])


def _package_version(package_name: str) -> str:
    try:
        return metadata.version(package_name)
    except metadata.PackageNotFoundError:
        return "not-installed"


@router.get("/health", response_model=HealthResponse, summary="AI service health and ML readiness")
def get_health() -> HealthResponse:
    settings = get_settings()
    ml_libraries = LibraryReadiness(
        numpy=_package_version("numpy"),
        pandas=_package_version("pandas"),
        scikit_learn=_package_version("scikit-learn"),
        river=_package_version("river"),
    )

    all_installed = all(
        version != "not-installed"
        for version in (
            ml_libraries.numpy,
            ml_libraries.pandas,
            ml_libraries.scikit_learn,
            ml_libraries.river,
        )
    )

    return HealthResponse(
        status="ok" if all_installed else "degraded",
        service="pace-ai-engine",
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(timezone.utc).isoformat(),
        ml_libraries=ml_libraries,
        capabilities=CapabilitiesStatus(
            behaviour_learning="pending_phase_5",
            goal_forecasting="pending_phase_6",
            adaptive_recommendations="pending_phase_7",
            purchase_simulator="pending_phase_7",
        ),
    )
