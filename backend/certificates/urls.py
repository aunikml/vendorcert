from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import IssuedCertificateViewSet

router = DefaultRouter()
router.register(r'certificates', IssuedCertificateViewSet, basename='certificate')

urlpatterns = [
    path('', include(router.urls)),
]
