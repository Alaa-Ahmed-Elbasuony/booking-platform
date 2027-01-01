import { Component, type ReactNode } from "react";
import { Button, PageHead } from "./ui";

/**
 * Without one, an error while drawing any component removes the whole page.
 * React only supports this as a class. It also logs the error by itself.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };

  static getDerivedStateFromError() {
    return { crashed: true };
  }

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <div className="bleed page-grid">
        <PageHead title="This page stopped working" />
        <p role="alert" className="mb-4">
          Something went wrong on our side. Reloading usually fixes it.
        </p>
        <div>
          <Button onClick={() => window.location.reload()}>Reload the page</Button>
        </div>
      </div>
    );
  }
}
