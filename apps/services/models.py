from django.db import models
from django.core.exceptions import ValidationError
from django.utils.text import slugify

class PriceType(models.TextChoices):
    FIXED = 'FIXED', 'Fixed Price'
    STARTING_FROM = 'STARTING_FROM', 'Starting From'
    PRICE_RANGE = 'PRICE_RANGE', 'Price Range'
    INSPECTION_REQUIRED = 'INSPECTION_REQUIRED', 'Inspection Required'

class Service(models.Model):
    """
    Service model - PostgreSQL source of truth for services and pricing.
    """
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='services', null=True, blank=True)
    name = models.CharField(max_length=150, help_text="e.g. Website Development, General Servicing")
    slug = models.SlugField(max_length=160, blank=True)
    description = models.TextField(blank=True, default="", help_text="Detailed explanation of what the service includes")
    category = models.CharField(max_length=100, default="Maintenance", help_text="e.g. Maintenance, Repair, Installation")
    
    price_type = models.CharField(
        max_length=30,
        choices=PriceType.choices,
        default=PriceType.STARTING_FROM,
        help_text="Pricing structure for this service"
    )
    price_amount = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Base/Starting/Fixed price in INR"
    )
    max_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Maximum price if price type is PRICE_RANGE"
    )
    currency = models.CharField(max_length=10, default="INR")
    estimated_duration = models.CharField(
        max_length=60,
        blank=True,
        help_text="Estimated duration (e.g. 45-60 mins, 2 hours)"
    )
    contact_number = models.CharField(
        max_length=30,
        blank=True,
        default="+91 98765 43210",
        help_text="Dedicated contact/WhatsApp number for this service"
    )
    is_active = models.BooleanField(default=True, help_text="Whether this service is currently offered")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['id']
        verbose_name = "Service"
        verbose_name_plural = "Services"
        unique_together = (('tenant', 'name'), ('tenant', 'slug'))

    def __str__(self):
        return f"{self.name} ({self.formatted_price})"

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.name)
        self.full_clean()
        super().save(*args, **kwargs)

    def clean(self):
        super().clean()
        # Price validation rules as per specification
        if self.price_type == PriceType.INSPECTION_REQUIRED:
            # Never treat an inspection-required service as having a confirmed fixed price
            if self.price_amount is not None and self.price_amount > 0:
                raise ValidationError({
                    'price_amount': "Inspection required service cannot have a fixed or starting price. Price is determined on inspection."
                })
            if self.max_price is not None and self.max_price > 0:
                raise ValidationError({
                    'max_price': "Inspection required service cannot have a max price."
                })
        elif self.price_type == PriceType.PRICE_RANGE:
            if self.price_amount is None or self.price_amount <= 0:
                raise ValidationError({
                    'price_amount': "Price range requires a valid minimum price (price_amount)."
                })
            if self.max_price is None or self.max_price <= 0:
                raise ValidationError({
                    'max_price': "Price range requires a valid maximum price (max_price)."
                })
            if self.max_price < self.price_amount:
                raise ValidationError({
                    'max_price': "Maximum price cannot be less than minimum price."
                })
        elif self.price_type in (PriceType.FIXED, PriceType.STARTING_FROM):
            if self.price_amount is None or self.price_amount <= 0:
                raise ValidationError({
                    'price_amount': f"{self.get_price_type_display()} requires a price amount greater than 0."
                })
            if self.max_price is not None and self.max_price > 0 and self.price_type == PriceType.FIXED:
                raise ValidationError({
                    'max_price': "Fixed price service cannot have a maximum price. Use Price Range if variable."
                })

    @property
    def formatted_price(self) -> str:
        symbol = "₹" if self.currency == "INR" else f"{self.currency} "

        def format_amount(amount):
            return f'{symbol}{amount:,.2f}'.removesuffix('.00')

        if self.price_type == PriceType.INSPECTION_REQUIRED:
            from apps.business.domain import is_it_business
            if is_it_business():
                return 'Quote after requirements review'
            return "Inspection required"
        elif self.price_type == PriceType.STARTING_FROM:
            return f"{format_amount(self.price_amount)} onwards"
        elif self.price_type == PriceType.FIXED:
            return format_amount(self.price_amount)
        elif self.price_type == PriceType.PRICE_RANGE:
            return f"{format_amount(self.price_amount)} - {format_amount(self.max_price)}"
        return "Contact shop"


class ServiceOffer(models.Model):
    """
    Promotional offer associated with a tenant and optionally a specific Service.
    When is_active=False, the offer is offline and not shown as currently running.
    """
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE, related_name='service_offers', null=True, blank=True)
    service = models.ForeignKey(
        Service,
        on_delete=models.SET_NULL,
        related_name='offers',
        null=True,
        blank=True,
        help_text="Optional linked service (e.g. Website Development)",
    )
    title = models.CharField(max_length=150, help_text="e.g. Website Offer")
    slug = models.SlugField(max_length=160, blank=True)
    description = models.TextField(blank=True, default="", help_text="Offer summary, terms, or promotional details")
    is_active = models.BooleanField(default=False, help_text="Whether this offer is currently live/running (unchecked = offline)")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['id']
        verbose_name = "Service Offer"
        verbose_name_plural = "Service Offers"
        unique_together = (('tenant', 'title'), ('tenant', 'slug'))

    def __str__(self):
        status = "Live" if self.is_active else "Offline"
        return f"{self.title} ({status})"

    def clean(self):
        super().clean()
        if self.service_id and self.tenant_id and self.service.tenant_id and self.service.tenant_id != self.tenant_id:
            raise ValidationError({'service': "Selected service belongs to a different workspace."})

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.title)
        self.full_clean()
        super().save(*args, **kwargs)


class ServiceOfferPlan(models.Model):
    """
    Tier or plan within a ServiceOffer (e.g. Basic, Business, Premium).
    """
    offer = models.ForeignKey(ServiceOffer, on_delete=models.CASCADE, related_name='plans')
    name = models.CharField(max_length=100, help_text="e.g. Basic, Business, Premium")
    price_amount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, help_text="Offer price")
    original_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True, help_text="Optional regular price before offer")
    currency = models.CharField(max_length=10, default="INR")
    description = models.TextField(blank=True, default="", help_text="Included deliverables and features")
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['sort_order', 'id']
        verbose_name = "Service Offer Plan"
        verbose_name_plural = "Service Offer Plans"
        unique_together = (('offer', 'name'),)

    def __str__(self):
        return f"{self.offer.title} - {self.name} ({self.formatted_price})"

    @property
    def formatted_price(self) -> str:
        if self.price_amount is None:
            return "Quote on Request"
        symbol = "₹" if self.currency == "INR" else f"{self.currency} "
        return f"{symbol}{self.price_amount:,.2f}".removesuffix('.00')

    @property
    def formatted_original_price(self) -> str:
        if self.original_price is None:
            return ""
        symbol = "₹" if self.currency == "INR" else f"{self.currency} "
        return f"{symbol}{self.original_price:,.2f}".removesuffix('.00')
