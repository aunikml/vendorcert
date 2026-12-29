from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import VdsCertificateViewSet, VdsTemplateView, VdsTemplatePreviewPdfView

router = DefaultRouter()
router.register(r'', VdsCertificateViewSet, basename='vds-certificate')

urlpatterns = [
    path('template/', VdsTemplateView.as_view(), name='vds-template'),
    path('template/preview-pdf/', VdsTemplatePreviewPdfView.as_view(), name='vds-template-preview-pdf'),
    path('', include(router.urls)),
]
