import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

interface RemoteStateAlertProps {
  isLoading?: boolean;
  isMutating?: boolean;
  error?: string | null;
  onRetry?: () => void | Promise<void>;
}

export function RemoteStateAlert({
  isLoading = false,
  isMutating = false,
  error,
  onRetry,
}: RemoteStateAlertProps) {
  if (!isLoading && !isMutating && !error) {
    return null;
  }

  if (error) {
    return (
      <Alert className="crm-panel rounded-[1.5rem] border-destructive/40 bg-destructive/8 text-destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle className="font-display text-base">Error de sincronización</AlertTitle>
        <AlertDescription className="gap-3 text-sm">
          <p>{error}</p>
          {onRetry ? (
            <div>
              <Button variant="outline" size="sm" className="gap-2 rounded-[0.9rem]" onClick={() => void onRetry()}>
                <RefreshCw className="h-4 w-4" />
                Reintentar
              </Button>
            </div>
          ) : null}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Alert className="crm-panel rounded-[1.4rem] border-primary/20 bg-primary/6 text-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-primary" />
      <AlertTitle className="font-display text-base">
        {isMutating ? 'Guardando cambios' : 'Sincronizando CRM'}
      </AlertTitle>
      <AlertDescription className="text-sm text-muted-foreground">
        {isMutating
          ? 'Esperá un momento mientras se aplican los cambios.'
          : 'Cargando datos.'}
      </AlertDescription>
    </Alert>
  );
}
