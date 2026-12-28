from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    TreasuryChallanViewSet,
    S3TDSCertificateViewSet,
    Schedule3TemplateView,
    Schedule3TemplatePreviewPdfView,
)

router = DefaultRouter()
router.register(r'challans', TreasuryChallanViewSet, basename='s3-tds-challan')
router.register(r'certificates', S3TDSCertificateViewSet, basename='s3-tds-certificate')

urlpatterns = [
    path('template/', Schedule3TemplateView.as_view(), name='s3-tds-template'),
    path('template/preview-pdf/', Schedule3TemplatePreviewPdfView.as_view(), name='s3-tds-template-preview-pdf'),
    path('', include(router.urls)),
]
