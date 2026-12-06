from django.urls import path
from .views import ServiceListView, ServiceDetailView, ServiceOfferListView

urlpatterns = [
    path('', ServiceListView.as_view(), name='service-list'),
    path('offers/', ServiceOfferListView.as_view(), name='service-offer-list'),
    path('<int:pk>/', ServiceDetailView.as_view(), name='service-detail'),
]
