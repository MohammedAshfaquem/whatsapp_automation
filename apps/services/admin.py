from django.contrib import admin
from apps.tenants.admin import TenantScopedAdminMixin
from .models import Service, ServiceOffer, ServiceOfferPlan


@admin.register(Service)
class ServiceAdmin(TenantScopedAdminMixin, admin.ModelAdmin):
    list_display = ('name', 'category', 'price_type', 'formatted_price', 'estimated_duration', 'is_active', 'updated_at')
    list_filter = ('category', 'price_type', 'is_active', 'created_at')
    search_fields = ('name', 'description', 'category')
    prepopulated_fields = {'slug': ('name',)}
    list_editable = ('is_active',)
    fieldsets = (
        ('Service Details', {
            'fields': ('name', 'slug', 'category', 'description', 'estimated_duration', 'is_active')
        }),
        ('Pricing Configuration', {
            'fields': ('price_type', 'price_amount', 'max_price', 'currency'),
            'description': 'Configure base price, price ranges, or mark as inspection required.'
        }),
    )


class ServiceOfferPlanInline(admin.TabularInline):
    model = ServiceOfferPlan
    extra = 1
    fields = ('name', 'price_amount', 'original_price', 'currency', 'description', 'sort_order', 'is_active')


@admin.register(ServiceOffer)
class ServiceOfferAdmin(TenantScopedAdminMixin, admin.ModelAdmin):
    list_display = ('title', 'service', 'is_active', 'updated_at')
    list_filter = ('is_active', 'created_at')
    search_fields = ('title', 'description', 'service__name')
    prepopulated_fields = {'slug': ('title',)}
    list_editable = ('is_active',)
    inlines = [ServiceOfferPlanInline]
