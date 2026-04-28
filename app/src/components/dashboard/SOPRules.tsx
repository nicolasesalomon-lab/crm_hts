import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { SOP_CRM } from '@/data/crmData';
import { useIsMobile } from '@/hooks/use-mobile';
import { CheckCircle2 } from 'lucide-react';

export function SOPRules() {
  const isMobile = useIsMobile();

  return (
    <Card className="min-w-0">
      <CardHeader className="space-y-1 pb-2">
        <CardTitle className="text-base font-semibold">Reglas CRM</CardTitle>
      </CardHeader>
      <CardContent className="min-w-0">
        {isMobile ? (
          <Accordion type="single" collapsible className="-mt-2 min-w-0">
            {SOP_CRM.map((rule, index) => (
              <AccordionItem key={index} value={`rule-${index}`} className="min-w-0">
                <AccordionTrigger className="min-w-0 max-w-full gap-3 py-3 hover:no-underline">
                  <div className="flex min-w-0 flex-1 items-start gap-3 text-left">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium leading-snug text-balance">{rule.regla}</p>
                    </div>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="break-words pl-7 pr-1 text-xs leading-relaxed text-muted-foreground">
                  {rule.detalle}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        ) : (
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
        )}
      </CardContent>
    </Card>
  );
}
