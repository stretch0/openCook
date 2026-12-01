import { useEffect, useState } from 'react';
import { Button } from '@opencook/ui';

type InstallPromptEvent = Event & { prompt: () => Promise<void> };

/** Shows an install button when the browser offers to install the PWA. */
export function InstallButton() {
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvent(e as InstallPromptEvent);
    };
    const onInstalled = () => setEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!event) return null;
  return (
    <Button
      variant="secondary"
      className="w-full"
      onClick={() => event.prompt()}
    >
      Install openCook on this device
    </Button>
  );
}
