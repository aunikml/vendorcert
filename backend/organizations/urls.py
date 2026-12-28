from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import OrganizationSettingsView, DepartmentViewSet

router = DefaultRouter()
router.register(r'organizations/departments', DepartmentViewSet, basename='department')

urlpatterns = [
    path('organizations/settings/', OrganizationSettingsView.as_view(), name='organization-settings'),
    path('', include(router.urls)),
]
