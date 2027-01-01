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
    const events = new EventSource(`/api/courts/${courtId}/events`);
    events.onmessage = refresh;
    // The browser reconnects by itself, but may have missed changes meanwhile.
    let dropped = false;
    events.onerror = () => {
      dropped = true;
    };
    events.onopen = () => {
      if (dropped) refresh();
      dropped = false;
    };
    return () => events.close();
  }, [courtId, queryClient]);
}
