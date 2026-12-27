export const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

const SCRIPT = "https://accounts.google.com/gsi/client?hl=vi";

/** The part of Google's library that we use. */
interface GoogleId {
  initialize: (options: {
    client_id: string;
    callback: (answer: { credential: string }) => void;
  }) => void;
  renderButton: (parent: HTMLElement, options: Record<string, string>) => void;
}

let loading: Promise<GoogleId> | null = null;
/** Google is told only once whom to answer, but the buttons on different pages differ in what they do. */
let onCredential: (credential: string) => void = () => undefined;

/** Google's script is only fetched once somebody looks at a page with its button. */
function load(): Promise<GoogleId> {
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => {
      const { google } = window as unknown as { google: { accounts: { id: GoogleId } } };
      const { id } = google.accounts;
      id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: ({ credential }) => {
          onCredential(credential);
        },
      });
      resolve(id);
    };
    script.onerror = () => {
      loading = null;
      reject(new Error("Google is not reachable"));
    };
    document.head.append(script);
  });
  return loading;
}

/** Put Google's own button (required by its terms) into `parent`; only the latest one works. */
export async function googleButton(
  parent: HTMLElement,
  text: "signin_with" | "continue_with",
  answer: (credential: string) => void,
): Promise<void> {
  onCredential = answer;
  const id = await load();
  id.renderButton(parent, { type: "standard", size: "large", text, locale: "vi" });
}
