import { useEffect, useState } from 'react';
import { EmptyState, ErrorState, SchemaForm, Spinner } from '@anvil/ui';
import type { JsonSchemaNode } from '@anvil/ui';
import { getIpcClient } from '@anvil/sdk';
import type { IpcResponse } from '@anvil/sdk';

interface SettingsFormProps {
  extensionId: string;
  onSaved: () => void;
}

type SettingsResponse = IpcResponse<'extensions.settings.get'>;

/** The per-extension settings form: the schema crosses the bridge serialised, the
 * save usecase owns validation, and its reason is the only error the form shows. */
export function SettingsForm({ extensionId, onSaved }: SettingsFormProps) {
  const [loaded, setLoaded] = useState<SettingsResponse | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | undefined>(undefined);

  useEffect(() => {
    let live = true;
    getIpcClient()
      .invoke('extensions.settings.get', { extensionId })
      .then((response) => {
        if (live) setLoaded(response);
      })
      .catch((error: unknown) => {
        if (live) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      live = false;
    };
  }, [extensionId]);

  if (loadError !== undefined) {
    return <ErrorState title="The settings could not be read" message={loadError} />;
  }
  if (loaded === undefined) {
    return <Spinner label="Loading settings" />;
  }
  if (loaded.status === 'rejected') {
    return (
      <ErrorState
        title="The settings are unavailable"
        message={loaded.reason ?? 'The extension refused to answer.'}
      />
    );
  }
  if (loaded.jsonSchema === undefined) {
    return (
      <EmptyState
        title="No settings to configure"
        hint="This extension declares no settings schema."
      />
    );
  }

  const save = (values: Record<string, unknown>): void => {
    setSaveError(undefined);
    getIpcClient()
      .invoke('extensions.settings.save', { extensionId, values })
      .then((response) => {
        if (response.status === 'rejected') {
          setSaveError(response.reason ?? 'The settings were rejected.');
          return;
        }
        onSaved();
      })
      .catch((error: unknown) => {
        setSaveError(error instanceof Error ? error.message : String(error));
      });
  };

  return (
    <div className="settings-form">
      {saveError === undefined ? null : (
        <p className="settings-form-error" role="alert">
          {saveError}
        </p>
      )}
      <SchemaForm
        jsonSchema={loaded.jsonSchema as JsonSchemaNode}
        initialValues={loaded.values ?? {}}
        onSubmit={save}
      />
    </div>
  );
}
