import uuid
import shutil
from pathlib import Path
from fastapi import APIRouter, Depends, UploadFile, File
from app.core.config import settings
from app.core.errors import AppHTTPException, ErrorCode
from app.models.user import User
from app.api.deps import get_current_user

router = APIRouter(prefix="/upload", tags=["Завантаження файлів"])

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}

@router.post("/image")
async def upload_image(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user)
):
    ext = Path(file.filename or "").suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AppHTTPException(
            status_code=400,
            code=ErrorCode.UPLOAD_INVALID_IMAGE_FORMAT,
            detail="Only image formats are allowed: PNG, JPG, JPEG, WEBP, GIF",
        )

    # Generate safe unique filename
    unique_name = f"{uuid.uuid4().hex}{ext}"
    dest_path = settings.UPLOAD_DIR / unique_name

    try:
        with open(dest_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
    except Exception as e:
        raise AppHTTPException(
            status_code=500,
            code=ErrorCode.UPLOAD_SAVE_FAILED,
            detail=f"Failed to save file: {str(e)}",
            params={"error": str(e)},
        )

    return {"url": f"/uploads/{unique_name}"}
