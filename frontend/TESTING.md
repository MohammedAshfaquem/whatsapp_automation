# Frontend component tests

Run `npm ci` and `npm test` from `frontend` (Node 20+ supported). `npm run test:watch` runs Vitest interactively, and `npm run build` compiles the production TypeScript + Vite bundle into `static/dist/`.

For local development, run `python manage.py runserver` from the repository root and `npm run dev` from `frontend` in a second terminal. Open `/app/` on the Vite URL and sign in there. Vite forwards Django routes to `http://127.0.0.1:8000` so authentication and API requests share the browser origin. Set `DJANGO_DEV_ORIGIN` in the Vite terminal if Django runs on another local port.

The Vitest suites under `frontend/tests/` import and render the actual React pages, modals, and hooks using React Testing Library and jsdom with mocked API and auth boundaries (no live Meta requests or external sends). Run the Django backend `pytest` suite separately for backend authorization, database transactions, and webhook/delivery verification.
