import { supabase } from '@/integrations/supabase/client';

export interface EcoCashPaymentData {
  orderId: string;
  phoneNumber: string;
}

export interface EcoCashResponse {
  success: boolean;
  reference?: string;
  status?: 'paid' | 'pending' | 'failed';
  providerReference?: string;
  error?: string;
}

class EcoCashService {
  async createPaymentOrder(paymentData: EcoCashPaymentData): Promise<EcoCashResponse> {
    const { data, error } = await supabase.functions.invoke('ecocash-payment', {
      body: { action: 'initiate', ...paymentData },
    });

    if (error) {
      return { success: false, error: error.message || 'Could not start EcoCash payment' };
    }

    if (!data?.success) {
      return { success: false, error: data?.error || 'EcoCash payment could not be started' };
    }

    return {
      success: true,
      reference: data.reference,
      status: data.status,
      providerReference: data.providerReference,
    };
  }

  async checkStatus(orderId: string): Promise<EcoCashResponse> {
    const { data, error } = await supabase.functions.invoke('ecocash-payment', {
      body: { action: 'status', orderId },
    });

    if (error) {
      return { success: false, error: error.message || 'Could not check EcoCash payment' };
    }

    return {
      success: Boolean(data?.success),
      reference: data?.reference,
      status: data?.status,
      providerReference: data?.providerReference,
      error: data?.error,
    };
  }
}

export default EcoCashService;
