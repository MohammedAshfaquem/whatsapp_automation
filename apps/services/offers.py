"""Service Offers module — query, match, and format active service offers and plans."""
import re
from typing import Optional

from apps.tenants.context import get_current_tenant
from .models import Service, ServiceOffer


NO_ACTIVE_OFFERS_TEXT = (
    "There are currently no offers running. "
    "Please check back later or contact our team for current pricing."
)


def get_active_offers(tenant=None, service: Optional[Service] = None):
    """Return active (online) ServiceOffer records scoped to tenant and optional service."""
    if tenant is None:
        tenant = get_current_tenant()
    qs = ServiceOffer.objects.filter(is_active=True).prefetch_related('plans', 'service')
    if tenant is not None:
        qs = qs.filter(tenant=tenant)
    if service is not None:
        qs = qs.filter(service=service)
    return qs.order_by('id')


def find_matching_offer(message: str = "", tenant=None, service: Optional[Service] = None) -> Optional[ServiceOffer]:
    """Find the best matching active offer for a customer enquiry, or None if no offers are live."""
    offers = list(get_active_offers(tenant=tenant))
    if not offers:
        return None

    if service is not None:
        for offer in offers:
            if offer.service_id == service.pk:
                return offer

    lower = (message or "").strip().lower()
    if lower:
        for offer in offers:
            if offer.title.lower() in lower:
                return offer
            if offer.service and offer.service.name.lower() in lower:
                return offer

        stopwords = {
            'offer', 'offers', 'discount', 'discounts', 'deal', 'deals',
            'promo', 'promos', 'any', 'your', 'what', 'have', 'with',
            'this', 'that', 'best', 'price', 'rate', 'plan', 'plans',
            'current', 'currently', 'running', 'available',
        }
        tokens = set(re.findall(r'\b\w{3,}\b', lower)) - stopwords
        if tokens:
            best_offer = None
            best_score = 0
            for offer in offers:
                haystack = f"{offer.title} {offer.description} {offer.service.name if offer.service else ''}".lower()
                offer_tokens = set(re.findall(r'\b\w{3,}\b', haystack)) - stopwords
                score = len(tokens.intersection(offer_tokens))
                if score > best_score:
                    best_score = score
                    best_offer = offer
            if best_offer is not None:
                return best_offer

    return offers[0] if len(offers) == 1 or service is None else None


def format_offer_reply(offer: ServiceOffer) -> str:
    """Format a single active ServiceOffer and its active plans for customer replies."""
    lines = [f"*{offer.title}*"]
    if offer.service:
        lines[0] += f" ({offer.service.name})"
    if offer.description:
        lines.append(offer.description)

    active_plans = [p for p in offer.plans.all() if p.is_active]
    if active_plans:
        lines.append("")
        lines.append("*Available Plans:*")
        for idx, plan in enumerate(active_plans, start=1):
            price_str = plan.formatted_price
            if plan.original_price and plan.price_amount is not None and plan.original_price > plan.price_amount:
                price_str = f"{price_str} (was {plan.formatted_original_price})"
            line = f"{idx}. *{plan.name}* — {price_str}"
            if plan.description:
                line += f"\n   {plan.description}"
            lines.append(line)

    return "\n".join(lines)


def get_offers_formatted_text(tenant=None, service: Optional[Service] = None) -> str:
    """Format all active offers, or return the offline/no-offers-running message."""
    offers = list(get_active_offers(tenant=tenant, service=service))
    if not offers:
        return NO_ACTIVE_OFFERS_TEXT
    return "\n\n".join(format_offer_reply(offer) for offer in offers)
