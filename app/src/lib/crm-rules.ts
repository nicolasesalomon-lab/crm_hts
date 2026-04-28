import type { Contacto, EstadoRelacion, EtapaComercial, Oportunidad, TipoCuenta } from '@/types/crm';

function inferEstadoRelacion(contact: Pick<Contacto, 'ultimoContacto' | 'etapaComercial' | 'estadoRelacion'>): EstadoRelacion {
  if (!contact.ultimoContacto) return 'Sin gestionar';
  if (contact.etapaComercial === 'Sin contactar') return 'Sin gestionar';
  return contact.estadoRelacion;
}

function inferTipoCuentaFromEtapa(etapa: EtapaComercial, current: TipoCuenta): TipoCuenta {
  if (etapa === 'Ganado') return 'Cliente';
  return current;
}

function inferEstadoRelacionFromTipoYEtapa(tipoCuenta: TipoCuenta, etapa: EtapaComercial, current: EstadoRelacion): EstadoRelacion {
  if (etapa === 'Ganado') return 'Activo';
  if (etapa === 'Sin contactar') return 'Sin gestionar';
  if (tipoCuenta === 'Prospecto' && current === 'Activo') return 'En prospección';
  if (tipoCuenta === 'Cliente' && current === 'Sin gestionar') return 'Activo';
  if (tipoCuenta === 'Excliente' && current === 'Activo') return 'Dormido';
  return current;
}

export function normalizeBusinessRules(contact: Contacto): Contacto {
  const tipoCuenta = inferTipoCuentaFromEtapa(contact.etapaComercial, contact.tipoCuenta);
  const estadoBase = inferEstadoRelacion(contact);
  const estadoRelacion = inferEstadoRelacionFromTipoYEtapa(tipoCuenta, contact.etapaComercial, estadoBase);
  const ultimoContacto = contact.ultimoContacto || contact.ultimaActividad || null;

  return {
    ...contact,
    tipoCuenta,
    estadoRelacion,
    ultimoContacto,
    etapaComercial: contact.etapaComercial,
    estado: contact.etapaComercial,
    ultimaActividad: ultimoContacto,
    esClienteHistorico: tipoCuenta !== 'Prospecto',
    segmento: contact.industria,
    ciudad: contact.zona,
    lineaSolucion: contact.solucionPrioritaria,
  };
}

export function getContactWarnings(contact: Contacto): string[] {
  const warnings: string[] = [];
  if (!contact.ultimoContacto) warnings.push('Sin último contacto');
  if (!contact.proximaAccion?.trim()) warnings.push('Sin próxima acción');
  if (!contact.fechaProximaAccion) warnings.push('Sin fecha próxima acción');
  if (contact.etapaComercial === 'Sin contactar' && contact.estadoRelacion === 'Activo') warnings.push('Etapa y relación inconsistentes');
  if (contact.tipoCuenta === 'Prospecto' && contact.estadoRelacion === 'Activo') warnings.push('Prospecto marcado como activo');
  if (contact.tipoCuenta === 'Cliente' && contact.estadoRelacion === 'Sin gestionar') warnings.push('Cliente sin gestionar');
  if (contact.fechaProximaAccion) {
    const days = Math.ceil((new Date(`${contact.fechaProximaAccion}T00:00:00`).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
    if (days < 0) warnings.push('Próxima acción vencida');
  }
  return warnings;
}

export function normalizeOpportunityRules(opportunity: Oportunidad): Oportunidad {
  return {
    ...opportunity,
    etapaComercial: opportunity.etapaComercial || opportunity.estado,
    estado: opportunity.etapaComercial || opportunity.estado,
  };
}
