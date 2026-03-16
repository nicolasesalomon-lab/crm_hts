import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SOP_CRM } from '@/data/crmData';
import { CheckCircle2 } from 'lucide-react';

export function SOPRules() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg font-semibold">SOP CRM - 8 Reglas de Oro</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {SOP_CRM.map((rule, index) => (
            <div key={index} className="flex items-start gap-3">
              <div className="mt-0.5 flex-shrink-0">
                <CheckCircle2 className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm font-medium">{rule.regla}</p>
                <p className="text-xs text-muted-foreground">{rule.detalle}</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
