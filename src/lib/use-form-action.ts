"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Drop-in replacement for React's useActionState (same [state, dispatch, pending] shape), built on plain
 * state. With the React canary bundled in Next 15.5, pages holding useActionState hooks could leave every
 * later refresh of the page suspended in production: forms stuck on "Saving…" and the page never updating.
 * Calling the server action directly still applies its revalidation to the page.
 */
export function useFormAction<State, Payload>(
  action: (state: Awaited<State>, payload: Payload) => State | Promise<State>,
  initialState: Awaited<State>,
): [state: Awaited<State>, dispatch: (payload: Payload) => Promise<void>, isPending: boolean] {
  const [state, setState] = useState<Awaited<State>>(initialState);
  const [pending, setPending] = useState(false);
  const current = useRef<Awaited<State>>(initialState);
  const busy = useRef(false);
  const latestAction = useRef(action);
  latestAction.current = action;

  const dispatch = useCallback(async (payload: Payload) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    try {
      const next = (await latestAction.current(current.current, payload)) as Awaited<State>;
      current.current = next;
      setState(next);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  return [state, dispatch, pending];
}
