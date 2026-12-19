import { useEffect, useId, useState } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { listUsedProjectTypes, PROJECT_TYPE_IDEAS } from "../features/quote/projectTypes";
import { mergeProjectTypeSuggestions } from "../features/quote/projectTypeSuggestions";
import { inputClassName } from "./FormField";

/** Campo de texto con sugerencias: tipos propios del usuario + ideas de varios oficios. */
export function ProjectTypeField({ id, registration }: { id: string; registration: UseFormRegisterReturn }) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState(() => mergeProjectTypeSuggestions([], PROJECT_TYPE_IDEAS));

  useEffect(() => {
    let alive = true;
    listUsedProjectTypes()
      .then((used) => { if (alive) setSuggestions(mergeProjectTypeSuggestions(used, PROJECT_TYPE_IDEAS)); })
      .catch(() => { /* Sin tipos propios: quedan solo las ideas. */ });
    return () => { alive = false; };
  }, []);

  return (
    <>
      <input
        id={id}
        className={inputClassName}
        list={listId}
        maxLength={60}
        autoComplete="off"
        placeholder="Elige una idea o escribe el tuyo"
        {...registration}
      />
      <datalist id={listId}>
        {suggestions.map((type) => <option key={type} value={type} />)}
      </datalist>
    </>
  );
}
