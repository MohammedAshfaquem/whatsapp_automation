"""Service selection and price/menu controls shared by WhatsApp and the portal."""
from apps.services.models import PriceType, Service
from apps.services.offers import NO_ACTIVE_OFFERS_TEXT, format_offer_reply, get_active_offers
from apps.services.services import get_active_services
from ..reply import ChatReply
from ..language import say
from . import text


def show_offer(message, conversation):
    tenant = getattr(conversation, 'tenant', None)
    svc = conversation.service
    if "_" in message:
        try:
            s_id = int(message.split("_")[-1])
            svc = get_active_services(tenant=tenant).filter(id=s_id).first() or svc
        except (ValueError, TypeError):
            pass

    offer = get_active_offers(tenant=tenant, service=svc).first()
    if not offer and svc is not None:
        offer = get_active_offers(tenant=tenant).first()
    if not offer:
        return ChatReply(NO_ACTIVE_OFFERS_TEXT)

    options = []
    if svc:
        options.append({"id": f"book_service_{svc.id}", "title": "Book Appointment"})
    options.append({"id": "view_services", "title": "View Services"})
    return ChatReply(format_offer_reply(offer), options=options)


def show_price(message, conversation):
    customer_name = conversation.customer.name or None
    options = None
    tenant = getattr(conversation, 'tenant', None)
    try:
        s_id = int(message.split("_")[-1])
        svc = get_active_services(tenant=tenant).filter(id=s_id).first()
    except (ValueError, TypeError):
        svc = conversation.service

    if svc:
        duration_str = f"\n• Duration: {svc.estimated_duration}" if svc.estimated_duration else ""
        desc_str = f"\n• Details: {svc.description}" if svc.description else ""
        prefix = f"Hi {customer_name}, our" if customer_name else "Our"
        active_offer = get_active_offers(tenant=tenant, service=svc).first()
        offer_str = f"\n\n{format_offer_reply(active_offer)}" if active_offer else ""
        reply_text = (
            f"{prefix} price for *{svc.name}* is {svc.formatted_price}.{duration_str}{desc_str}{offer_str}\n\n"
            f"Would you like to schedule an appointment for this service?"
        )
        if svc.price_type == PriceType.INSPECTION_REQUIRED:
            reply_text = text.inspection_price_reply(svc, conversation.customer.preferred_language)
            if active_offer:
                reply_text += f"\n\n{format_offer_reply(active_offer)}"
            reply_text += '\n\n' + say('request_visit', conversation.customer.preferred_language)
        options = [
            {"id": f"book_service_{svc.id}", "title": "Book Appointment"},
            {"id": "view_services", "title": "View Services"}
        ]
        conversation.service = svc
        conversation.save(update_fields=['service'])
    else:
        reply_text = "Please select a service from our menu to view its price."
    return ChatReply(reply_text, options=options)


def select_service(message, conversation, entity, fallback_reply=None):
    customer_name = conversation.customer.name or None
    options = None
    tenant = getattr(conversation, 'tenant', None)
    selected_svc = entity if getattr(entity, 'price_type', None) is not None else None
    if not selected_svc and "_" in message:
        try:
            s_id = int(message.split("_")[-1])
            selected_svc = get_active_services(tenant=tenant).filter(id=s_id).first()
        except (ValueError, TypeError):
            pass

    if selected_svc:
        conversation.service = selected_svc
        conversation.save(update_fields=['service'])
        prefix = f"Great {customer_name}! " if customer_name else "Great! "
        reply_text = f"{prefix}Would you like to check the service price or book an appointment?"
        options = [
            {"id": f"check_price_{selected_svc.id}", "title": "Check Price"},
            {"id": f"book_service_{selected_svc.id}", "title": "Book Appointment"}
        ]
        if get_active_offers(tenant=tenant, service=selected_svc).exists():
            options.append({"id": f"check_offer_{selected_svc.id}", "title": "View Offer"})
    else:
        reply_text = fallback_reply or 'Please select a service from our menu.'
    return ChatReply(reply_text, options=options)


def list_services(conversation):
    customer_name = conversation.customer.name or None
    options = None
    tenant = getattr(conversation, 'tenant', None)
    active_services = list(get_active_services(tenant=tenant))
    if not active_services:
        reply_text = "No services are currently listed. Please contact our shop directly."
        options = []
    else:
        prefix = f"Sure {customer_name}! " if customer_name else "Sure! "
        reply_text = f"{prefix}Which service are you interested in?"
        options = [
            {
                "id": f"service_{s.id}",
                "title": s.name[:24],
                "description": s.formatted_price[:72]
            }
            for s in active_services[:10]
        ]
    return ChatReply(reply_text, options=options)


def list_products(conversation):
    from apps.business.models import Product
    customer_name = conversation.customer.name or None
    tenant = getattr(conversation, 'tenant', None)
    qs = Product.objects.filter(is_active=True)
    if tenant is not None:
        qs = qs.filter(tenant=tenant)
    products = list(qs.order_by('id'))
    if not products:
        return ChatReply("No products are currently listed. Please contact our team directly.", options=[])
    prefix = f"Sure {customer_name}! " if customer_name else "Sure! "
    options = [
        {
            "id": f"product_{p.id}",
            "title": p.name[:24],
            "description": (p.tagline or p.formatted_pricing or p.description)[:72],
        }
        for p in products[:10]
    ]
    return ChatReply(f"{prefix}Which product would you like to explore?", options=options)


def show_product(message, conversation):
    from apps.business.models import FeatureAvailability, Product
    tenant = getattr(conversation, 'tenant', None)
    qs = Product.objects.filter(is_active=True)
    if tenant is not None:
        qs = qs.filter(tenant=tenant)
    prod = None
    if "_" in message:
        try:
            p_id = int(message.split("_")[-1])
            prod = qs.filter(id=p_id).first()
        except (ValueError, TypeError):
            pass
    if not prod:
        return list_products(conversation)

    caps = prod.capabilities.filter(is_active=True, status=FeatureAvailability.AVAILABLE)
    cap_bullets = "\n".join(f"• *{c.name}* — {c.description}" for c in caps[:4])
    lines = [f"*{prod.name}*"]
    if prod.tagline or prod.description:
        lines.append(prod.tagline or prod.description)
    if prod.intended_customers:
        lines.append(f"\n*Intended for:* {prod.intended_customers}")
    if cap_bullets:
        lines.append(f"\n*Verified Capabilities:*\n{cap_bullets}")
    lines.append(f"\nPricing: {prod.formatted_pricing}")
    lines.append("\nWould you like to schedule a walkthrough demo?")
    options = [
        {"id": "book", "title": "Request Consultation"},
        {"id": "view_products", "title": "View Products"},
        {"id": "talk to agent", "title": "Talk to Team"},
    ]
    return ChatReply("\n".join(lines), options=options)


def new_customer_menu(conversation):
    from apps.business.models import Product
    tenant = getattr(conversation, 'tenant', None)
    prod_qs = Product.objects.filter(is_active=True)
    if tenant is not None:
        prod_qs = prod_qs.filter(tenant=tenant)

    options = [
        {"id": "view_services", "title": "Explore Services", "description": "Websites, Mobile Apps, UI/UX & Custom Software"},
    ]
    if prod_qs.exists():
        options.append({"id": "view_products", "title": "Explore Products", "description": "TABLO & WhatsApp Automation + CRM"})
    if get_active_offers(tenant=tenant).exists():
        options.append({"id": "view_offers", "title": "Current Offers", "description": "View live promotional plans & pricing"})
    options.extend([
        {"id": "book", "title": "Request Consultation", "description": "Schedule a discovery or project call"},
        {"id": "talk to agent", "title": "Talk to Sales", "description": "Speak directly with our team"},
        {"id": "change_language", "title": "Change Language", "description": "English or Manglish"},
        {"id": "main menu", "title": "Back to Main Menu", "description": "Return to start"},
    ])
    return ChatReply("Great! We'd love to help with your project. What are you looking for?", options=options)


def existing_customer_menu(conversation):
    options = [
        {"id": "booking status", "title": "Check Booking Status", "description": "View your upcoming or past requests"},
        {"id": "support_technical", "title": "Project / Tech Support", "description": "Help with an ongoing project or issue"},
        {"id": "support_billing", "title": "Billing & Invoices", "description": "Payment, invoice, or renewal queries"},
        {"id": "book", "title": "Request New Service", "description": "Start a new project or consultation"},
        {"id": "talk to agent", "title": "Talk to Team", "description": "Connect directly with our team"},
        {"id": "change_language", "title": "Change Language", "description": "English or Manglish"},
        {"id": "main menu", "title": "Back to Main Menu", "description": "Return to start"},
    ]
    return ChatReply("Welcome back! How can our team assist you today?", options=options)


def language_menu(conversation, customer_type: str = 'new'):
    prefix = 'existing' if customer_type == 'existing' else 'new'
    options = [
        {"id": f"set_lang_{prefix}_en", "title": "English", "description": "Continue in English"},
        {"id": f"set_lang_{prefix}_ml", "title": "Malayalam (മലയാളം)", "description": "മലയാളത്തിൽ തുടരുക"},
        {"id": f"set_lang_{prefix}_manglish", "title": "Manglish", "description": "Malayalam in English script"},
        {"id": f"set_lang_{prefix}_hi", "title": "Hindi (हिन्दी)", "description": "हिन्दी में जारी रखें"},
    ]
    from apps.business.domain import is_it_business
    if is_it_business():
        options = [option for option in options if option['id'].endswith(('_en','_manglish'))]
    return ChatReply("Please choose your preferred language:", options=options)


def set_language_reply(conversation, customer_type: str = ''):
    lang = conversation.customer.preferred_language
    confirmations = {
        'en': 'Language set to English.',
        'ml': 'ഭാഷ മലയാളത്തിലേക്ക് മാറ്റി.',
        'manglish': 'Language Manglish-ilekku maatti.',
        'hi': 'भाषा हिन्दी में सेट हो गई है।',
    }
    conf = confirmations.get(lang, confirmations['en'])
    if customer_type == 'existing':
        reply = existing_customer_menu(conversation)
        return ChatReply(f"{conf}\n\n{reply.text}", options=reply.options)
    if customer_type == 'new':
        reply = new_customer_menu(conversation)
        return ChatReply(f"{conf}\n\n{reply.text}", options=reply.options)
    from apps.business.models import BusinessProfile
    profile = BusinessProfile.get_active(tenant=getattr(conversation, 'tenant', None))
    company = profile.shop_name if profile else 'Neoriz Solutions'
    msg = f"{conf}\n\n*{company}*\n{say('greeting', lang)}"
    options = [
        {"id": "customer_type_new", "title": "New Customer"},
        {"id": "customer_type_existing", "title": "Existing Client"},
    ]
    return ChatReply(msg, options=options)


def show_all_offers(conversation):
    from apps.services.offers import get_offers_formatted_text
    tenant = getattr(conversation, 'tenant', None)
    text_reply = get_offers_formatted_text(tenant=tenant)
    options = [
        {"id": "book", "title": "Request Consultation"},
        {"id": "view_services", "title": "View Services"},
        {"id": "talk to agent", "title": "Talk to Team"},
    ]
    return ChatReply(text_reply, options=options)


def support_prompt(kind: str):
    if kind == 'billing':
        msg = (
            "For billing, invoices, or payment queries, please share your company/project name "
            "or invoice reference, and our team will assist you."
        )
    else:
        msg = (
            "Please share your company/project name and briefly describe the technical issue or update you need. "
            "Our support team will review it right away."
        )
    options = [
        {"id": "talk to agent", "title": "Talk to Team"},
        {"id": "main menu", "title": "Main Menu"},
    ]
    return ChatReply(msg, options=options)


