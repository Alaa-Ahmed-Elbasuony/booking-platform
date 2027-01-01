import { Link } from "react-router";
import { PageHead } from "../components/ui";
import { usePageMeta } from "../usePageMeta";

export function NotFoundPage() {
  usePageMeta({ title: "Page not found | Mal3ab" });
  return (
    <>
      <PageHead title="Page not found" />
      <Link to="/" className="justify-self-start text-pitch underline">
        Browse courts
      </Link>
    </>
  );
}
