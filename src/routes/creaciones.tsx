import { useEffect, useRef } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Instagram } from "lucide-react";
import { GallerySkeleton, InstagramGallery } from "@/components/site/InstagramGallery";
import { galleryQueryOptions } from "@/lib/gallery-query";
import { pagesToLoad } from "@/lib/instagram";
import { CONTACT } from "@/lib/site";

const TITLE = "Creaciones — Croissants, tartas y dulces de autor en Benidorm | Yas&Rose";
const DESC =
  "Catálogo visual de Yas&Rose desde Instagram: croissants, brioches, tartas personalizadas y dulces de autor artesanales en Benidorm.";
const MAX_INITIAL_PAGES = 12;

export const Route = createFileRoute("/creaciones")({
  validateSearch: (search: Record<string, unknown>): { page?: number } => {
    const page = Number(search["page"]);
    return Number.isInteger(page) && page > 1 ? { page } : {};
  },
  loaderDeps: ({ search }) => ({ page: search.page ?? 1 }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureInfiniteQueryData({
      ...galleryQueryOptions,
      pages: Math.min(pagesToLoad(deps.page), MAX_INITIAL_PAGES),
    }),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "/creaciones" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "/creaciones" }],
  }),
  errorComponent: ({ error }: ErrorComponentProps) => {
    console.error(error);
    return (
      <p className="px-4 py-24 text-center text-muted-foreground">
        No hemos podido cargar las creaciones. Vuelve a intentarlo en un momento.
      </p>
    );
  },
  notFoundComponent: () => (
    <p className="px-4 py-24 text-center text-muted-foreground">Página no encontrada.</p>
  ),
  component: Creations,
});

const NAV_BTN =
  "inline-flex items-center gap-1 border border-ink px-4 py-2 text-sm uppercase tracking-widest transition-colors";

function Creations() {
  const initialData = Route.useLoaderData();
  const { page = 1 } = Route.useSearch();
  const { data, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } =
    useInfiniteQuery({
      ...galleryQueryOptions,
      initialData,
    });

  const loaded = data.pages.length;
  useEffect(() => {
    if (loaded < pagesToLoad(page) && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) {
      void fetchNextPage();
    }
  }, [loaded, page, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const pages = data.pages.filter((loadedPage) => loadedPage.posts.length > 0);
  const waiting = page > pages.length && hasNextPage && !isFetchNextPageError;
  const current = waiting ? page : Math.max(1, Math.min(page, pages.length));
  const posts = pages[current - 1]?.posts;
  const canNext = current < pages.length || (hasNextPage && !isFetchNextPageError);

  const top = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [current]);

  return (
    <>
      <section className="bg-ink py-20 text-center text-ink-foreground">
        <p className="text-xs uppercase tracking-[0.35em] text-gold">Catálogo visual</p>
        <h1 className="mx-auto mt-4 max-w-3xl px-4 font-serif text-4xl md:text-6xl">
          Nuestras creaciones
        </h1>
        <p className="mx-auto mt-4 max-w-xl px-4 opacity-80">
          Toca cualquier dulce para verlo de cerca y preguntarnos por él directamente por WhatsApp.
        </p>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-16">
        <div ref={top} className="scroll-mt-24">
          {posts ? <InstagramGallery posts={posts} /> : <GallerySkeleton />}
        </div>
        {(current > 1 || canNext) && (
          <nav
            aria-label="Paginación de creaciones"
            className="mt-10 flex items-center justify-center gap-4"
          >
            {current > 1 ? (
              <Link
                to="/creaciones"
                search={current - 1 > 1 ? { page: current - 1 } : {}}
                resetScroll={false}
                rel="prev"
                className={`${NAV_BTN} hover:bg-ink hover:text-ink-foreground`}
              >
                <ChevronLeft size={16} /> Anterior
              </Link>
            ) : (
              <span aria-disabled="true" className={`${NAV_BTN} opacity-30`}>
                <ChevronLeft size={16} /> Anterior
              </span>
            )}
            <span
              className="text-sm uppercase tracking-widest text-muted-foreground"
              aria-current="page"
            >
              Página {current}
            </span>
            {canNext ? (
              <Link
                to="/creaciones"
                search={{ page: current + 1 }}
                resetScroll={false}
                rel="next"
                className={`${NAV_BTN} hover:bg-ink hover:text-ink-foreground`}
              >
                Siguiente <ChevronRight size={16} />
              </Link>
            ) : (
              <span aria-disabled="true" className={`${NAV_BTN} opacity-30`}>
                Siguiente <ChevronRight size={16} />
              </span>
            )}
          </nav>
        )}
        <div className="mt-12 text-center">
          <a
            href={CONTACT.instagram}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 border border-ink px-6 py-3 text-sm uppercase tracking-widest transition-colors hover:bg-ink hover:text-ink-foreground"
          >
            <Instagram size={16} /> Seguir {CONTACT.instagramHandle}
          </a>
        </div>
      </section>
    </>
  );
}
