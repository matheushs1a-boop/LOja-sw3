"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  INITIAL_AUDIT_LOG,
  INITIAL_EVENTS,
  INITIAL_HISTORY,
  INITIAL_INVENTORY,
  INITIAL_ITEMS,
  INITIAL_PLAYERS,
  INITIAL_POSTS,
} from "@/data/mockData";
import {
  calcItemPrice,
  DEMO_COUPONS,
  formatNow,
  formatRyo,
  NOTE_STATUS_META,
} from "@/lib/format";
import type {
  AuditLogEntry,
  EventSchedule,
  InventoryEntry,
  MuralKind,
  MuralPost,
  NoteStatus,
  PlayerProfile,
  RyoTransaction,
  ShopItem,
  ToastState,
} from "@/types/sw3";

interface CreateMuralPostInput {
  tipo: MuralKind;
  titulo: string;
  texto: string;
}

export type UpsertItemInput = Omit<ShopItem, "id"> & { id?: number };

interface StoreContextValue {
  saldo: number;
  isAdmin: boolean;
  desconto: number;
  cupom: string;
  vendas: number;
  items: ShopItem[];
  inv: InventoryEntry[];
  hist: RyoTransaction[];
  posts: MuralPost[];
  players: PlayerProfile[];
  log: AuditLogEntry[];
  events: EventSchedule[];
  eventEndMs: number;
  pendingNotesCount: number;
  toast: ToastState;
  showToast: (message: string, error?: boolean) => void;
  toggleRole: () => void;
  buyItem: (itemId: number) => boolean;
  applyCoupon: (code: string) => boolean;
  createMuralPost: (input: CreateMuralPostInput) => boolean;
  adjustPlayerRyo: (playerId: string, amount: number, sign: 1 | -1) => boolean;
  addPlayerNote: (playerId: string, texto: string) => boolean;
  updateNoteStatus: (
    playerId: string,
    noteId: string,
    status: NoteStatus,
  ) => void;
  upsertItem: (input: UpsertItemInput) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const EVENT_DURATION_MS = ((2 * 24 + 14) * 3600 + 22 * 60) * 1000;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [saldo, setSaldo] = useState(12500);
  const [isAdmin, setIsAdmin] = useState(true);
  const [desconto, setDesconto] = useState(0);
  const [cupom, setCupom] = useState("");
  const [vendas, setVendas] = useState(4);
  const [items, setItems] = useState<ShopItem[]>(INITIAL_ITEMS);
  const [inv, setInv] = useState<InventoryEntry[]>(INITIAL_INVENTORY);
  const [hist, setHist] = useState<RyoTransaction[]>(INITIAL_HISTORY);
  const [posts, setPosts] = useState<MuralPost[]>(INITIAL_POSTS);
  const [players, setPlayers] = useState<PlayerProfile[]>(INITIAL_PLAYERS);
  const [log, setLog] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOG);
  const [events] = useState<EventSchedule[]>(INITIAL_EVENTS);
  const [eventEndMs] = useState<number>(() => Date.now() + EVENT_DURATION_MS);
  const [toast, setToast] = useState<ToastState>({
    message: "",
    error: false,
    visible: false,
  });

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, error = false) => {
    setToast({ message, error, visible: true });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, 3000);
  }, []);

  const toggleRole = useCallback(() => {
    setIsAdmin((prev) => {
      const next = !prev;
      showToast(
        next
          ? "Agora você vê o site como staff"
          : "Agora você vê o site como jogador",
      );
      return next;
    });
  }, [showToast]);

  /**
   * Simula a função SQL transacional do Supabase.
   * Na integração real (Codex): chamar `supabase.rpc('comprar_item', { item_id, cupom })`.
   * O frontend nunca envia o preço nem altera o saldo diretamente no banco.
   */
  const buyItem = useCallback(
    (itemId: number): boolean => {
      const item = items.find((x) => x.id === itemId);
      if (!item) return false;
      const finalPrice = calcItemPrice(item, desconto);
      if (item.estoque <= 0 || saldo < finalPrice) {
        showToast(
          "Compra não concluída: saldo ou estoque mudou. Abra o item de novo.",
          true,
        );
        return false;
      }

      const timestamp = formatNow();
      const nextSaldo = saldo - finalPrice;

      setSaldo(nextSaldo);
      setVendas((v) => v + 1);
      setItems((prev) =>
        prev.map((x) =>
          x.id === itemId ? { ...x, estoque: x.estoque - 1 } : x,
        ),
      );
      setInv((prev) => {
        const exists = prev.find((x) => x.nome === item.nome);
        if (exists) {
          return prev.map((x) =>
            x.nome === item.nome ? { ...x, quantidade: x.quantidade + 1 } : x,
          );
        }
        return [
          ...prev,
          {
            nome: item.nome,
            raridade: item.raridade,
            icone: item.icone,
            quantidade: 1,
          },
        ];
      });
      setHist((prev) => [
        {
          id: `tx-${Date.now()}`,
          data: timestamp,
          descricao: item.nome,
          valor: -finalPrice,
        },
        ...prev,
      ]);
      setPlayers((prev) =>
        prev.map((pl) =>
          pl.id === "kaito"
            ? {
                ...pl,
                ryo: nextSaldo,
                notas: [
                  {
                    id: `note-${Date.now()}`,
                    texto: `Entregar ${item.nome} no RP`,
                    status: "pendente",
                    alteradoPor: "Sistema (compra)",
                    alteradoEm: timestamp,
                  },
                  ...pl.notas,
                ],
              }
            : pl,
        ),
      );
      setLog((prev) => [
        {
          id: `log-${Date.now()}`,
          horario: timestamp,
          staff: "Sistema",
          acao: `@kaito comprou ${item.nome} por ${formatRyo(finalPrice)} Ryō`,
        },
        ...prev,
      ]);

      return true;
    },
    [desconto, items, saldo, showToast],
  );

  const applyCoupon = useCallback(
    (rawCode: string): boolean => {
      const code = rawCode.trim().toUpperCase();
      if (!code) {
        showToast("Digite um código de cupom", true);
        return false;
      }
      const pct = DEMO_COUPONS[code];
      if (!pct) {
        showToast(`O cupom ${code} não existe ou já expirou`, true);
        return false;
      }
      setDesconto(pct);
      setCupom(code);
      showToast(`Cupom aplicado: ${pct}% de desconto`);
      return true;
    },
    [showToast],
  );

  const createMuralPost = useCallback(
    ({ tipo, titulo, texto }: CreateMuralPostInput): boolean => {
      const cleanTitle = titulo.trim();
      const cleanText = texto.trim();
      if (!cleanTitle) {
        showToast("Dê um título ao anúncio", true);
        return false;
      }
      if (!cleanText) {
        showToast("Escreva os detalhes do anúncio", true);
        return false;
      }

      const newPost: MuralPost = {
        id: `post-${Date.now()}`,
        tipo,
        titulo: cleanTitle,
        texto: cleanText,
        autor: tipo === "aviso" ? "Você (staff)" : "@kaito",
        horario: "Agora",
      };

      setPosts((prev) => {
        const firstUnpinned = prev.findIndex((p) => !p.fixado);
        const copy = [...prev];
        copy.splice(
          firstUnpinned < 0 ? copy.length : firstUnpinned,
          0,
          newPost,
        );
        return copy;
      });
      showToast("Anúncio publicado");
      return true;
    },
    [showToast],
  );

  const adjustPlayerRyo = useCallback(
    (playerId: string, amount: number, sign: 1 | -1): boolean => {
      const player = players.find((x) => x.id === playerId);
      if (!player) return false;
      if (!Number.isFinite(amount) || amount <= 0) {
        showToast("Digite uma quantidade de Ryō maior que zero", true);
        return false;
      }
      if (sign < 0 && player.ryo < amount) {
        showToast(
          `${player.nome.split(" ")[0]} tem só 両 ${formatRyo(player.ryo)}`,
          true,
        );
        return false;
      }

      const timestamp = formatNow();
      const nextRyo = player.ryo + sign * amount;

      setPlayers((prev) =>
        prev.map((x) => (x.id === playerId ? { ...x, ryo: nextRyo } : x)),
      );

      if (player.id === "kaito") {
        setSaldo(nextRyo);
        setHist((prev) => [
          {
            id: `tx-${Date.now()}`,
            data: timestamp,
            descricao: sign > 0 ? "Recebido da staff" : "Removido pela staff",
            valor: sign * amount,
          },
          ...prev,
        ]);
      }

      setLog((prev) => [
        {
          id: `log-${Date.now()}`,
          horario: timestamp,
          staff: "Você",
          acao: `${sign > 0 ? "Deu" : "Tirou"} ${formatRyo(amount)} Ryō ${sign > 0 ? "para" : "de"} ${player.usuario}`,
        },
        ...prev,
      ]);
      showToast(
        `${sign > 0 ? "Você deu" : "Você tirou"} 両 ${formatRyo(amount)} ${sign > 0 ? "para" : "de"} ${player.usuario}`,
      );
      return true;
    },
    [players, showToast],
  );

  const addPlayerNote = useCallback(
    (playerId: string, rawText: string): boolean => {
      const texto = rawText.trim();
      const player = players.find((x) => x.id === playerId);
      if (!player) return false;
      if (!texto) {
        showToast("Escreva o texto da nota", true);
        return false;
      }

      const timestamp = formatNow();
      setPlayers((prev) =>
        prev.map((x) =>
          x.id === playerId
            ? {
                ...x,
                notas: [
                  {
                    id: `note-${Date.now()}`,
                    texto,
                    status: "pendente",
                    alteradoPor: "Você",
                    alteradoEm: timestamp,
                  },
                  ...x.notas,
                ],
              }
            : x,
        ),
      );
      setLog((prev) => [
        {
          id: `log-${Date.now()}`,
          horario: timestamp,
          staff: "Você",
          acao: `Criou uma nota para ${player.usuario}`,
        },
        ...prev,
      ]);
      showToast("Nota criada como pendente");
      return true;
    },
    [players, showToast],
  );

  const updateNoteStatus = useCallback(
    (playerId: string, noteId: string, status: NoteStatus) => {
      const player = players.find((x) => x.id === playerId);
      const note = player?.notas.find((n) => n.id === noteId);
      if (!player || !note || note.status === status) return;

      const timestamp = formatNow();
      const labelLower = NOTE_STATUS_META[status].label.toLowerCase();

      setPlayers((prev) =>
        prev.map((x) =>
          x.id === playerId
            ? {
                ...x,
                notas: x.notas.map((n) =>
                  n.id === noteId
                    ? {
                        ...n,
                        status,
                        alteradoPor: "Você",
                        alteradoEm: timestamp,
                      }
                    : n,
                ),
              }
            : x,
        ),
      );
      setLog((prev) => [
        {
          id: `log-${Date.now()}`,
          horario: timestamp,
          staff: "Você",
          acao: `Marcou a nota "${note.texto}" de ${player.usuario} como ${labelLower}`,
        },
        ...prev,
      ]);
      showToast(`Nota marcada como ${labelLower}`);
    },
    [players, showToast],
  );

  const upsertItem = useCallback(
    (input: UpsertItemInput) => {
      const timestamp = formatNow();
      if (input.id) {
        setItems((prev) =>
          prev.map((it) =>
            it.id === input.id ? { ...it, ...input, id: it.id } : it,
          ),
        );
        setLog((prev) => [
          {
            id: `log-${Date.now()}`,
            horario: timestamp,
            staff: "Você",
            acao: `Editou o item ${input.nome} (両 ${formatRyo(input.preco)}, estoque ${input.estoque})`,
          },
          ...prev,
        ]);
        showToast(`Item "${input.nome}" atualizado`);
      } else {
        const nextId =
          items.reduce((max, it) => Math.max(max, it.id), 0) + 1;
        setItems((prev) => [{ ...input, id: nextId, ativo: true }, ...prev]);
        setLog((prev) => [
          {
            id: `log-${Date.now()}`,
            horario: timestamp,
            staff: "Você",
            acao: `Cadastrou o item ${input.nome} por ${formatRyo(input.preco)} Ryō`,
          },
          ...prev,
        ]);
        showToast(`Item "${input.nome}" cadastrado na loja`);
      }
    },
    [items, showToast],
  );

  const pendingNotesCount = useMemo(
    () =>
      players.reduce(
        (acc, p) => acc + p.notas.filter((n) => n.status === "pendente").length,
        0,
      ),
    [players],
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      saldo,
      isAdmin,
      desconto,
      cupom,
      vendas,
      items,
      inv,
      hist,
      posts,
      players,
      log,
      events,
      eventEndMs,
      pendingNotesCount,
      toast,
      showToast,
      toggleRole,
      buyItem,
      applyCoupon,
      createMuralPost,
      adjustPlayerRyo,
      addPlayerNote,
      updateNoteStatus,
      upsertItem,
    }),
    [
      saldo,
      isAdmin,
      desconto,
      cupom,
      vendas,
      items,
      inv,
      hist,
      posts,
      players,
      log,
      events,
      eventEndMs,
      pendingNotesCount,
      toast,
      showToast,
      toggleRole,
      buyItem,
      applyCoupon,
      createMuralPost,
      adjustPlayerRyo,
      addPlayerNote,
      updateNoteStatus,
      upsertItem,
    ],
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error("useStore precisa ser usado dentro de StoreProvider");
  }
  return ctx;
}
