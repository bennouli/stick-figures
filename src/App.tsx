import { clsx } from "clsx";
import {
  type ComponentProps,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useNavigationType,
  useParams,
  useSearchParams,
} from "react-router";
import { AccountLink } from "./account/AccountLink";
import { AccountPage } from "./account/AccountPage";
import { ACCOUNT_PATH } from "./account/paths";
import { useAccountOnDevice } from "./account/useAccountOnDevice";
import { useMetronomeContext } from "./audio/MetronomeContext";
import { Exercises } from "./components/Exercises";
import { Impressum, Privacy } from "./components/Legal";
import { Logo } from "./components/Logo";
import { Metronome } from "./components/Metronome";
import { AnalyticsConsent } from "./consent/AnalyticsConsent";
import { HEADER_SLOT_ID } from "./editor/HeaderActions";
import { copyExercise, newExerciseId, newSheetExercise } from "./editor/sheet";
import type { OnSave } from "./editor/useSheetEditor";
import type { Exercise } from "./exercise/model";
import {
  type ExerciseStore,
  type StoredExercise,
  useExercises,
  withId,
} from "./exercise/store";
import { passing } from "./lib/useConfirmLeave";
import { Notices } from "./notices/Notices";
import { OutdatedBar } from "./notices/OutdatedBar";
import { SoundProvider } from "./playback/SoundProvider";
import { useDeleteExercise } from "./routines/DeleteExerciseWarning";
import { type Routine, routinesUsing } from "./routines/model";
import { CATALOG_PATH, ROUTINES_ROUTE } from "./routines/paths";
import { usePractisedAt } from "./routines/practising";
import { Routines } from "./routines/Routines";
import { type RoutineStore, useRoutines } from "./routines/store";
import { useEditedRecord } from "./store/editing";
import type { Swap } from "./store/held";
import { useStoreMode } from "./store/useRecords";
import { SwapQuestion } from "./swap/SwapQuestion";
import { useSwapEditing } from "./swap/useSwapEditing";
import type { SwapAnswer } from "./swap/useSwapQuestion";
import { buttonBase, buttonVariant } from "./ui/buttonStyles";

// alphaTab is large; load the sheet editor on demand.
const SheetEditor = lazy(() => import("./editor/SheetEditor"));

// The addresses of an exercise in the list and in the editor. An exercise that is stored already may have an
// id with a character that an address writes in another way, such as a slash.
const exercisePath = (id: string) => `/exercises/${encodeURIComponent(id)}`;
const editorPath = (id: string) => `/editor/${encodeURIComponent(id)}`;

const TABS = {
  exercises: "/exercises",
  routines: CATALOG_PATH,
  metronome: "/metronome",
  editor: "/editor",
};
/** Sent along when the editor closes, so the Editor tab starts a new exercise next time. */
const CLOSED_EDITOR = { closedEditor: true };

/** The app. Needs a data router around it, since the editor blocks navigation while it has unsaved changes. */
export default function App() {
  return useStoreMode() === "emptied" ? <StartAnew /> : <Shell />;
}

/**
 * Another tab has removed an account's data from the device, and this one has forgotten what it held of it
 * because it cannot read what is left (rule A14). Nothing is drawn, so nothing of it stays on the screen and
 * no unsaved change holds the page back, and the app is loaded anew at the Exercises list.
 */
function StartAnew() {
  useEffect(() => window.location.replace(TABS.exercises), []);
  return null;
}

/** The app shell: the header with its tabs, and what the address names below it. */
function Shell() {
  const accountsGone = useAccountOnDevice();
  const exerciseStore = useExercises();
  const routineStore = useRoutines();
  const { active, paths } = useTabs(accountsGone.times);
  // Practising takes the whole screen: the header, the analytics question and the footer are not shown around it.
  const practised = usePractisedAt(
    useLocation().pathname,
    routineStore.find,
    exerciseStore.find,
  );
  const practising = !!practised;
  const outdated = useStoreMode() === "outdated";

  return (
    <SoundProvider>
      <div className="flex h-full flex-col">
        {outdated && <OutdatedBar />}
        {!practising && (
          /* With what the editor puts into it, it is one row from 1024px on and does not grow on a phone, down to
             320px. That is why the gaps and the tabs are narrower at these widths. */
          <header className="flex flex-wrap items-center gap-x-2 gap-y-4 page-px page-pt pb-4 sm:gap-x-4 lg:max-xl:gap-x-2">
            <h1>
              <Logo className="h-8 w-auto" />
            </h1>
            {/* Four tabs are wider than a phone. There they take a row of their own, share what room is left
                over, and scroll inside the row before they would make the page wider than the screen. */}
            <nav className="order-last flex w-full min-w-0 gap-1 overflow-x-auto sm:order-none sm:ml-4 sm:w-auto sm:gap-1.5 sm:overflow-visible">
              <Tab to={paths.exercises} current={active === "exercises"}>
                Exercises
              </Tab>
              <Tab to={paths.routines} current={active === "routines"}>
                Routines
              </Tab>
              <Tab to={paths.metronome} current={active === "metronome"}>
                Metronome
              </Tab>
              <Tab to={paths.editor} current={active === "editor"}>
                Editor
              </Tab>
            </nav>
            {/* Empty it takes no room, not even a gap: at 744px the links would not fit beside the tabs. On a
                phone what is put into it are items of the header themselves (see HeaderActions). */}
            <span
              id={HEADER_SLOT_ID}
              className="peer contents items-center gap-1.5 empty:hidden sm:ml-auto sm:flex"
            />
            <span className="ml-auto flex items-center sm:peer-not-empty:ml-0">
              <AccountLink />
              <GitHubLink />
            </span>
          </header>
        )}
        <main className="min-h-0 flex-1 overflow-auto">
          <Pages leaving={accountsGone.leaving}>
            <Route
              path="/exercises/:id?"
              element={
                <ExercisesPage
                  exerciseStore={exerciseStore}
                  routineStore={routineStore}
                />
              }
            />
            <Route
              path={ROUTINES_ROUTE}
              element={
                <Routines
                  routineStore={routineStore}
                  exerciseStore={exerciseStore}
                  practised={practised}
                />
              }
            />
            <Route path="/metronome" element={<Metronome />} />
            <Route path="/editor" element={<NewExercise />} />
            <Route
              path="/editor/:id"
              element={
                <EditorPage
                  exerciseStore={exerciseStore}
                  routines={routineStore.routines}
                />
              }
            />
            <Route path={ACCOUNT_PATH} element={<AccountPage />} />
            <Route path="/impressum" element={<Impressum />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="*" element={<Navigate to="/exercises" replace />} />
          </Pages>
        </main>
        <AnalyticsConsent hidden={practising} />
        <Notices />
        {!practising && <LegalFooter />}
      </div>
    </SoundProvider>
  );
}

/** The page at the current address. None while the tab is `leaving` it, as an account's data has gone from the device. */
const Pages = ({
  leaving,
  children,
}: {
  leaving: boolean;
  children: ReactNode;
}) => (leaving ? null : <Routes>{children}</Routes>);

/**
 * The tab for the current address, and the address each tab last showed, so a tab returns to it. They are
 * forgotten when an account's data has gone from the device, which `accountsGone` counts: what they led to
 * is gone, too.
 */
function useTabs(accountsGone: number) {
  const { pathname, search, state } = useLocation();
  // Only the close itself counts, not coming back to the page it led to.
  const closed = useNavigationType() === "PUSH" && state?.closedEditor;
  const path = pathname + search;
  const active = pathname.split("/")[1];
  const [last, setLast] = useState({ path: "", paths: TABS, accountsGone });
  if (accountsGone !== last.accountsGone) {
    setLast({ path, paths: TABS, accountsGone });
  } else if (path !== last.path) {
    const paths = closed ? { ...last.paths, editor: TABS.editor } : last.paths;
    setLast({
      path,
      paths: active in TABS ? { ...paths, [active]: path } : paths,
      accountsGone,
    });
  }
  return { active, paths: last.paths };
}

/** Looks like a Toggle, but inverted when current, so it reads apart from selections. */
function Tab({
  current,
  ...props
}: {
  to: string;
  current: boolean;
  children: string;
}) {
  return (
    <Link
      aria-current={current ? "page" : undefined}
      className={clsx(
        buttonBase,
        "rounded-xl min-h-11 flex-auto shrink-0 px-1.5 py-2.5 text-center text-sm font-semibold sm:flex-none sm:px-4 sm:text-base lg:max-xl:px-2.5",
        current ? "bg-fg text-bg" : buttonVariant("secondary"),
      )}
      {...props}
    />
  );
}

function LegalFooter() {
  const linkClass =
    "flex min-h-11 items-center px-2 transition-colors hover:text-fg";
  return (
    <footer className="flex justify-center gap-2 safe-pb text-xs text-fg-muted">
      <Link to="/impressum" className={linkClass}>
        Impressum
      </Link>
      <Link to="/privacy" className={linkClass}>
        Privacy
      </Link>
    </footer>
  );
}

const REPO_URL = "https://github.com/bennouli/stick-figures";

function GitHubLink() {
  return (
    <a
      href={REPO_URL}
      target="_blank"
      rel="noreferrer"
      aria-label="GitHub repository"
      title="GitHub repository"
      className="flex min-h-11 items-center px-1 text-fg-muted transition-colors hover:text-fg"
    >
      <svg
        viewBox="0 0 16 16"
        className="size-7"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656" />
      </svg>
    </a>
  );
}

function ExercisesPage({
  exerciseStore,
  routineStore,
}: {
  exerciseStore: ExerciseStore;
  routineStore: RoutineStore;
}) {
  const { id } = useParams();
  const navigate = useNavigate();
  const deleting = useDeleteExercise(exerciseStore, routineStore);
  return (
    <>
      <Exercises
        builtIn={exerciseStore.builtIn}
        own={exerciseStore.own}
        selectedId={id}
        // Browsing the list replaces the address, so back leaves the list instead of stepping through it.
        onSelect={(next) => navigate(exercisePath(next), { replace: true })}
        onEdit={(item) => navigate(editorPath(item.exercise.id))}
        onEditCopy={(ex) => navigate(editCopyPath(newExerciseId(), ex.id))}
        // One that routines use asks first.
        onDelete={deleting.remove}
      />
      {deleting.warning}
    </>
  );
}

const editCopyPath = (id: string, copyOf: string) =>
  `${editorPath(id)}?copyOf=${encodeURIComponent(copyOf)}`;

/** Gives a new exercise, or a copy, its id, so its address stays the same once it is saved. */
function NewExercise({ copyOf }: { copyOf?: string }) {
  const [id] = useState(newExerciseId);
  return (
    <Navigate to={copyOf ? editCopyPath(id, copyOf) : editorPath(id)} replace />
  );
}

/** Built-in exercises are read-only, so their address edits a copy. */
function EditorPage({
  exerciseStore,
  routines,
}: {
  exerciseStore: ExerciseStore;
  routines: Routine[];
}) {
  const { id = "" } = useParams();
  const builtIn = exerciseStore.builtIn.some((e) => e.id === id);
  const navigate = useNavigate();
  // Kept here and not in the address, so a reload opens the copy like any saved exercise.
  const [savedCopy, setSavedCopy] = useState("");

  /** Carries on with the copy an exercise was just saved as. */
  const editCopy = (copy: string) => {
    setSavedCopy(copy);
    // In place of this address, so back does not reopen the exercise the copy was made from.
    navigate(editorPath(copy), { replace: true });
  };

  /** What an editor is keyed by when it has gone on with another exercise than the one it opened, by the id of the other. */
  const [keys, setKeys] = useState<Record<string, string>>({});
  /** The same editor goes on with the exercise `to`, and with everything that is in it: only its address changes, so nothing is asked. */
  const goOn = useCallback(
    (from: string, to: string) => {
      setKeys((known) => ({ ...known, [to]: known[from] ?? from }));
      passing(() => navigate(editorPath(to), { replace: true }));
    },
    [navigate],
  );
  // A save that makes a new exercise changes no routine.
  const usedBy = exerciseStore.savesAsNew(id)
    ? []
    : routinesUsing(routines, id);

  return builtIn ? (
    <NewExercise copyOf={id} />
  ) : (
    <EditExercise
      key={keys[id] ?? id}
      address={id}
      exerciseStore={exerciseStore}
      onGoOn={goOn}
      usedBy={usedBy}
      justSaved={id === savedCopy}
      onSavedCopy={editCopy}
    />
  );
}

/**
 * What the editor opens for an id: the saved exercise, or else a new one under that id, which is a copy
 * of `original` when there is one. Nothing, when a new exercise may not be made under the id because the
 * id belongs to something else or is none a new exercise can have (rule E11). This is the one place that
 * makes an exercise for an address.
 */
const opening = (
  exerciseStore: ExerciseStore,
  id: string,
  original: Exercise | undefined,
) =>
  exerciseStore.findToEdit(id) ??
  (exerciseStore.mayMake(id)
    ? original
      ? copyExercise(original, id)
      : newSheetExercise(id)
    : undefined);

/** What the address names as the exercise that a new one is a copy of: its id, and the exercise when it is there. */
function useCopyOf(exerciseStore: ExerciseStore) {
  const [params] = useSearchParams();
  const copyOf = params.get("copyOf") ?? undefined;
  return {
    copyOf,
    original: copyOf === undefined ? undefined : exerciseStore.find(copyOf),
  };
}

/** What a new exercise is a copy of when there is none to be edited under `id`: what the address asks for, or else the account's version of a swap whose other side cannot be read. */
const copyInstead = (
  exerciseStore: ExerciseStore,
  id: string,
  copyOf: string | undefined,
) => copyOf ?? exerciseStore.find(id)?.id;

/** What a swapped exercise is called in the question about its swap: the title its entry in the list shows (rule W2). */
const titleInList = ({ account, device }: Swap<StoredExercise>) =>
  (account ?? device).content.exercise.title;

interface EditExerciseProps extends Pick<
  ComponentProps<typeof SheetEditor>,
  "usedBy" | "justSaved" | "onSavedCopy"
> {
  /** The id that the address names. */
  address: string;
  exerciseStore: ExerciseStore;
  /** The editor that was opened at one address goes on with the exercise at another. */
  onGoOn: (from: string, to: string) => void;
}

/**
 * Edits the saved exercise with the id at this address. An id not saved yet is a new exercise, or a copy of `?copyOf`.
 * An id that belongs to something else, or that no new exercise can have, gets neither: its address is
 * replaced by that of a new exercise with a fresh id, so that reload and Back do not return to it (rule
 * E11). When there is an exercise to be seen under the id, one with a swap that no question can be asked
 * about, the new one is a copy of it.
 * Every saved exercise opens in the sheet editor, including ones the removed grid editor made: their
 * compiled exercise is complete, and saving replaces the grid source with the sheet's.
 *
 * A swapped exercise asks first which version to open, before the editor shows anything, and an exercise
 * that becomes swapped while its editor is open asks there at once (rules W4 and W12: `useSwapEditing`).
 *
 * An exercise that becomes one this version of the app cannot read while its editor is open stays as it is:
 * the next save is stored as a new exercise, and the editor goes on with that one (rule D10). So it does when
 * a save had to wait and another tab has changed the exercise since (rule Y12).
 */
function EditExercise({
  address,
  exerciseStore,
  onGoOn,
  ...editor
}: EditExerciseProps) {
  const { takeBeats } = useMetronomeContext();
  const { copyOf, original } = useCopyOf(exerciseStore);
  const navigate = useNavigate();
  // What the editor remembers of the record it edits: as it was when it opened, and after each of its
  // own saves and each answer to the swap question anew. A save onto a record that has arrived since is
  // a conflict (rule Y12).
  const { id, instead, opened, remember } = useEditedRecord(
    "exercise",
    address,
    newExerciseId,
  );
  // The address follows the exercise that is edited.
  useEffect(() => {
    if (id !== address) onGoOn(address, id);
  }, [id, address, onGoOn]);
  // What opens is decided once, when the editor opens. An exercise that is deleted elsewhere while it is
  // being edited keeps its editor and its id, and saving brings it back.
  const [answer, onAnswer] = useState<SwapAnswer>();
  const swap = useSwapEditing("exercise", id, {
    open: () => opening(exerciseStore, id, original),
    from: (stored) => stored.exercise,
    remember,
    answer,
    onAnswer,
  });
  if (swap.stage === "nothing")
    return <NewExercise copyOf={copyInstead(exerciseStore, id, copyOf)} />;
  // As when the editor is closed: the Editor tab starts a new exercise next time.
  if (swap.stage === "left")
    return <Navigate to={TABS.exercises} state={CLOSED_EDITOR} />;

  /**
   * Stores what the editor saves: the exercise it edits, or a copy, which is an exercise of its own that no
   * editor has opened. What it edits has the id `edits`, the one it was opened with, wherever it is stored.
   */
  const saveFrom =
    (edits: string): OnSave =>
    (item, changed) => {
      if (item.exercise.id === edits)
        remember(
          exerciseStore.save(withId(id, item), { opened, changed, instead }),
        );
      else exerciseStore.save(item);
    };

  /** Back to the exercise, or to what an unsaved copy was made from. */
  const close = () => {
    const shown = exerciseStore.find(id) ?? original;
    // As when it is picked from the list.
    if (shown) takeBeats(shown.timeSignature.beats);
    navigate(shown ? exercisePath(shown.id) : TABS.exercises, {
      state: CLOSED_EDITOR,
    });
  };

  const { question } = swap;
  return (
    <>
      {question && (
        <SwapQuestion name={titleInList(question.swap)} {...question} />
      )}
      {swap.stage === "editing" && (
        <Suspense fallback={<p className="page-pad">Loading editor…</p>}>
          {/* Keyed, so the editor starts anew when it is told to show another version. */}
          <SheetEditor
            key={swap.editing.round}
            initial={swap.editing.initial}
            onTopOf={swap.editing.onTopOf}
            onSave={saveFrom(swap.editing.initial.id)}
            onClose={close}
            {...editor}
          />
        </Suspense>
      )}
    </>
  );
}
