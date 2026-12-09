from django.apps import AppConfig

class ChatbotConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.chatbot'
    verbose_name = 'Chatbot & Conversations'

    def ready(self):
        from .inbox_events import register_delivery_events
        register_delivery_events()
