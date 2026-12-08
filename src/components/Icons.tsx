import type { IconeItemId, IconeUiId } from "@/types";

export interface SwIconProps {
  name: IconeItemId | IconeUiId;
  className?: string;
}

export function SwIcon({ name, className = "i" }: SwIconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {name === "kunai" && (
        <>
          <path d="M12 2l3 8-3 4-3-4z" />
          <path d="M12 14v4.5" />
          <circle cx="12" cy="20.5" r="1.8" />
        </>
      )}
      {name === "shuriken" && (
        <>
          <path d="M12 2l2 8 8 2-8 2-2 8-2-8-8-2 8-2z" />
          <circle cx="12" cy="12" r="1.6" />
        </>
      )}
      {name === "scroll" && (
        <>
          <rect x="5" y="4" width="14" height="16" rx="1" />
          <path d="M3 4h18M3 20h18M8.5 9h7M8.5 12.5h5" />
        </>
      )}
      {name === "flame" && (
        <path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-6 1 1 2 2 2 3 0-3 0-5 1-7z" />
      )}
      {name === "mask" && (
        <>
          <path d="M5 5c4-2 10-2 14 0 0 8-3 14-7 14S5 13 5 5z" />
          <path d="M8 10l3 1M16 10l-3 1M10 15h4" />
        </>
      )}
      {name === "flask" && (
        <>
          <path d="M9 3h6M10 3v5l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
          <path d="M7.2 15h9.6" />
        </>
      )}
      {name === "vest" && (
        <>
          <path d="M8 3l4 3 4-3 4 4-2 3v11H6V10L4 7z" />
          <path d="M12 6v15M8.5 13h2M13.5 13h2" />
        </>
      )}
      {name === "pill" && (
        <>
          <rect
            x="3"
            y="9"
            width="18"
            height="6"
            rx="3"
            transform="rotate(-35 12 12)"
          />
          <path d="M9.5 8.4l5 7.2" />
        </>
      )}
      {name === "spiral" && (
        <path d="M12 12a2 2 0 1 1 2 2 4 4 0 1 1-4-4 6 6 0 1 1 6 6" />
      )}
      {name === "sword" && (
        <>
          <path d="M14 3h7v7L11 20l-3-3z" />
          <path d="M5 15l4 4M3 21l3-3" />
        </>
      )}
      {name === "i-loja" && (
        <>
          <path d="M5 8h14l-1 12H6z" />
          <path d="M9 8a3 3 0 0 1 6 0" />
        </>
      )}
      {name === "i-missoes" && (
        <>
          <path d="M6 3h12v18l-6-4-6 4z" />
          <path d="M9 8h6M9 11.5h4" />
        </>
      )}
      {name === "i-eventos" && (
        <>
          <rect x="7" y="6" width="10" height="13" rx="4" />
          <path d="M12 2v4M10 19v3h4v-3M7 12.5h10" />
        </>
      )}
      {name === "i-mural" && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="1.5" />
          <path d="M7 9h6M7 13h10M7 17h4" />
        </>
      )}
      {name === "i-perfil" && (
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
        </>
      )}
      {name === "i-admin" && (
        <>
          <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
          <path d="M9 12l2 2 4-4" />
        </>
      )}
      {name === "i-search" && (
        <>
          <circle cx="11" cy="11" r="6.5" />
          <path d="M20 20l-4.2-4.2" />
        </>
      )}
      {name === "i-clock" && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
      {name === "i-down" && <path d="M12 5v14M6 13l6 6 6-6" />}
      {name === "i-up" && <path d="M12 19V5M6 11l6-6 6 6" />}
      {name === "i-plus" && <path d="M12 5v14M5 12h14" />}
      {name === "i-edit" && (
        <>
          <path d="M4 20h4L19 9l-4-4L4 16z" />
          <path d="M13.5 6.5l4 4" />
        </>
      )}
      {name === "i-trash" && (
        <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
      )}
      {name === "i-img" && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="2" />
          <path d="M21 16l-5-5-9 9" />
        </>
      )}
      {name === "i-x" && <path d="M6 6l12 12M18 6L6 18" />}
      {name === "i-back" && <path d="M19 12H5M11 6l-6 6 6 6" />}
      {name === "i-card" && (
        <>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <circle cx="9" cy="10" r="2.2" />
          <path d="M6.5 16c.6-1.8 1.5-2.5 2.5-2.5s1.9.7 2.5 2.5M14 9h4M14 13h4" />
        </>
      )}
      {name === "i-som" && (
        <>
          <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
          <path d="M15.5 9a4 4 0 0 1 0 6" />
          <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" />
        </>
      )}
      {name === "i-play" && <path d="M8 5.5v13l10.5-6.5z" />}
      {name === "i-pause" && (
        <>
          <path d="M9 5.5v13" />
          <path d="M15 5.5v13" />
        </>
      )}
      {name === "i-eye" && (
        <>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
      {name === "i-ajustes" && (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 .92-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51.92H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </>
      )}
    </svg>
  );
}
