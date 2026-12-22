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

/** Google's script is only fetched once somebody looks at a page with its button. */
function load(clientId: string, onCredential: (credential: string) => void): Promise<GoogleId> {
  loading ??= new Promise<GoogleId>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => {
      const { google } = window as unknown as { google: { accounts: { id: GoogleId } } };
      const { id } = google.accounts;
      id.initialize({
        client_id: clientId,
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

/** Put Google's own button (required by its terms) into `parent`. */
export async function googleButton(
  parent: HTMLElement,
  clientId: string,
  onCredential: (credential: string) => void,
): Promise<void> {
  const id = await load(clientId, onCredential);
  id.renderButton(parent, { type: "standard", size: "large", text: "continue_with", locale: "vi" });
}
