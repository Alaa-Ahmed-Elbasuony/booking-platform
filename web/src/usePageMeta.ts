import { useEffect } from "react";

const SITE = import.meta.env.VITE_SITE_URL || window.location.origin;

type Meta = {
  title: string;
  description?: string;
  /** The address search engines should list. Pages without one stay out of them. */
  path?: string;
  /** Facts about the page in schema.org terms, for richer search results. */
  data?: object;
};

const DEFAULT_DESCRIPTION = document.querySelector<HTMLMetaElement>("meta[name=description]")?.content ?? "";

function setMeta(key: "name" | "property", value: string, content: string | undefined) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${key}="${value}"]`);
  if (content === undefined) return tag?.remove();
  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(key, value);
    document.head.append(tag);
  }
  tag.content = content;
}

/** Describes the open page to browser tabs and search engines. */
export function usePageMeta({ title, description = DEFAULT_DESCRIPTION, path, data }: Meta) {
  const json = data && JSON.stringify({ "@context": "https://schema.org", ...data });

  useEffect(() => {
    document.title = title;
    setMeta("name", "description", description);
    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("property", "og:url", path && SITE + path);
    setMeta("name", "robots", path ? undefined : "noindex");

    const added: HTMLElement[] = [];
    if (path) {
      const canonical = document.createElement("link");
      canonical.rel = "canonical";
      canonical.href = SITE + path;
      added.push(canonical);
    }
    if (json) {
      const script = document.createElement("script");
      script.type = "application/ld+json";
      script.textContent = json;
      added.push(script);
    }
    document.head.append(...added);
    return () => added.forEach((tag) => tag.remove());
  }, [title, description, path, json]);
}
