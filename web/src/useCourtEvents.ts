import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/** Refetches a court's slots and bookings as soon as the server says they changed. */
export function useCourtEvents(courtId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["slots", courtId] });
      void queryClient.invalidateQueries({ queryKey: ["bookings", "court", courtId] });
    };
    let events: EventSource | null = null;
    // After any gap in the connection, changes may have been missed.
    let missed = false;

    function connect() {
      events = new EventSource(`/api/courts/${courtId}/events`);
      events.onmessage = refresh;
      // The browser reconnects by itself.
      events.onerror = () => {
        missed = true;
      };
      events.onopen = () => {
        if (missed) refresh();
        missed = false;
      };
    }
    // A tab nobody is looking at should not keep the server busy.
    function onVisibility() {
      if (document.hidden) {
        events?.close();
        events = null;
        missed = true;
      } else if (!events) connect();
    }

    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      events?.close();
    };
  }, [courtId, queryClient]);
}
