from rest_framework import serializers
from .models import Service, ServiceOffer, ServiceOfferPlan


class ServiceSerializer(serializers.ModelSerializer):
    formatted_price = serializers.ReadOnlyField()

    class Meta:
        model = Service
        fields = [
            'id',
            'name',
            'slug',
            'category',
            'description',
            'price_type',
            'price_amount',
            'max_price',
            'currency',
            'formatted_price',
            'estimated_duration',
            'is_active',
            'created_at',
            'updated_at'
        ]


class ServiceOfferPlanSerializer(serializers.ModelSerializer):
    formatted_price = serializers.ReadOnlyField()
    formatted_original_price = serializers.ReadOnlyField()

    class Meta:
        model = ServiceOfferPlan
        fields = [
            'id',
            'name',
            'price_amount',
            'original_price',
            'currency',
            'formatted_price',
            'formatted_original_price',
            'description',
            'sort_order',
            'is_active',
            'created_at',
            'updated_at',
        ]


class ServiceOfferSerializer(serializers.ModelSerializer):
    plans = ServiceOfferPlanSerializer(many=True, read_only=True)
    service_name = serializers.CharField(source='service.name', read_only=True, default=None)

    class Meta:
        model = ServiceOffer
        fields = [
            'id',
            'service',
            'service_name',
            'title',
            'slug',
            'description',
            'is_active',
            'plans',
            'created_at',
            'updated_at',
        ]
