/** The browser's own speech recognition, where it has one. */
interface Recognizer {
  lang: string;
  onresult: (e: { results: { 0: { transcript: string } }[] }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
  start(): void;
}
type Maker = new () => Recognizer;
const w = window as unknown as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
const Speech = w.SpeechRecognition ?? w.webkitSpeechRecognition;

/** Listens for one sentence. Null when the browser can't. */
export const dictate =
  Speech &&
  (() =>
    new Promise<string>((done, fail) => {
      const r = new Speech();
      r.lang = "en-US";
      r.onresult = (e) => done(e.results[0]![0].transcript);
      r.onerror = (e) =>
        fail(
          new Error(
            e.error === "not-allowed"
              ? "Allow the microphone in your browser to talk to Pod."
              : "We didn't catch that. Try again, or type it.",
          ),
        );
      r.onend = () => fail(new Error("We didn't catch that. Try again, or type it."));
      r.start();
    }));
