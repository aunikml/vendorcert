from django.urls import path
from .views import (
    BatchAggregationListView,
    BatchVendorAggregationDetailView,
    BatchTransactionListView,
    DashboardSummaryView,
)

urlpatterns = [
    path('batches/<int:batch_id>/aggregations/', BatchAggregationListView.as_view(), name='batch-aggregations'),
    path(
        'batches/<int:batch_id>/aggregations/<int:vendor_id>/',
        BatchVendorAggregationDetailView.as_view(),
        name='batch-vendor-aggregation-detail',
    ),
    path('batches/<int:batch_id>/transactions/', BatchTransactionListView.as_view(), name='batch-transactions'),
    path('dashboard/summary/', DashboardSummaryView.as_view(), name='dashboard-summary'),
]
