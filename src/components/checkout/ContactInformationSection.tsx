import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface FormData {
  email: string; firstName: string; lastName: string; address: string; city: string; zipCode: string; country: string; ecocashPhone: string;
}

interface ContactInformationSectionProps {
  formData: FormData;
  setFormData: (data: FormData) => void;
  showEcoCashPhone: boolean;
}

const ContactInformationSection: React.FC<ContactInformationSectionProps> = ({ formData, setFormData, showEcoCashPhone }) => (
  <section className="bg-background border border-border rounded-lg p-4 space-y-3">
    <h2 className="text-sm font-semibold">Contact details</h2>
    <div className="space-y-1.5">
      <Label htmlFor="email" className="text-xs">Email</Label>
      <Input id="email" type="email" inputMode="email" autoComplete="email" className="h-11" value={formData.email}
        onChange={(e) => setFormData({ ...formData, email: e.target.value })} placeholder="you@example.com" required />
    </div>
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <Label htmlFor="firstName" className="text-xs">First name</Label>
        <Input id="firstName" autoComplete="given-name" className="h-11" value={formData.firstName}
          onChange={(e) => setFormData({ ...formData, firstName: e.target.value })} required />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="lastName" className="text-xs">Last name</Label>
        <Input id="lastName" autoComplete="family-name" className="h-11" value={formData.lastName}
          onChange={(e) => setFormData({ ...formData, lastName: e.target.value })} required />
      </div>
    </div>
    {showEcoCashPhone && (
      <div className="space-y-1.5">
        <Label htmlFor="ecocashPhone" className="text-xs">EcoCash mobile number</Label>
        <Input id="ecocashPhone" type="tel" inputMode="tel" autoComplete="tel" className="h-11" value={formData.ecocashPhone}
          onChange={(e) => setFormData({ ...formData, ecocashPhone: e.target.value })} placeholder="077 123 4567 or +263 77 123 4567" required />
        <p className="text-xs text-muted-foreground">EcoCash will send a payment approval prompt to this phone.</p>
      </div>
    )}
  </section>
);

export default ContactInformationSection;
