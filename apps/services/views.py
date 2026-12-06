from rest_framework import generics
from rest_framework.permissions import AllowAny
from drf_spectacular.utils import extend_schema
from .models import Service, ServiceOffer
from .serializers import ServiceSerializer, ServiceOfferSerializer


@extend_schema(tags=['AC Services'], summary='List all active AC services')
class ServiceListView(generics.ListAPIView):
    """List all active AC services with pricing information."""
    queryset = Service.objects.filter(is_active=True).order_by('id')
    serializer_class = ServiceSerializer
    permission_classes = [AllowAny]


@extend_schema(tags=['AC Services'], summary='Retrieve single AC service details')
class ServiceDetailView(generics.RetrieveAPIView):
    """Retrieve details for a single active AC service."""
    queryset = Service.objects.filter(is_active=True)
    serializer_class = ServiceSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        return super().get_queryset().filter(tenant=getattr(self.request, 'tenant', None))


@extend_schema(tags=['Service Offers'], summary='List all active service offers')
class ServiceOfferListView(generics.ListAPIView):
    """List all currently active (live) service offers and their plans."""
    queryset = ServiceOffer.objects.filter(is_active=True).prefetch_related('plans', 'service').order_by('id')
    serializer_class = ServiceOfferSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        tenant = getattr(self.request, 'tenant', None)
        qs = super().get_queryset()
        return qs.filter(tenant=tenant) if tenant is not None else qs
