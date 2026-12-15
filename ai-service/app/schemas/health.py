from pydantic import BaseModel


class LibraryReadiness(BaseModel):
    numpy: str
    pandas: str
    scikit_learn: str
    river: str


class CapabilitiesStatus(BaseModel):
    behaviour_learning: str
    goal_forecasting: str
    adaptive_recommendations: str
    purchase_simulator: str


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    environment: str
    timestamp: str
    ml_libraries: LibraryReadiness
    capabilities: CapabilitiesStatus
