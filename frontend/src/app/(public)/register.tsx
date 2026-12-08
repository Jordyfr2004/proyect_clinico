import { useState } from "react";
import { router } from "expo-router";
import {
  AppHeader,
  Button,
  Field,
  Notice,
  PasswordField,
  Screen,
  Section,
} from "@/components/ui/patient-ui";
import { DateField } from "@/components/ui/date-field";
import { useAuth } from "@/features/auth/auth-context";
import type { RegisterPatientInput } from "@/features/auth/types";
import { validateRegistration } from "@/features/auth/validation";
import { FIELD_LIMITS, sanitize } from "@/validation/fieldRules";
const empty: RegisterPatientInput = {
  nombres: "",
  cedula: "",
  email: "",
  telefono: "",
  direccion: "",
  fecha_nacimiento: "",
  password: "",
  password_confirmation: "",
};

export default function Register() {
  const { signUp } = useAuth();
  const [form, setForm] = useState(empty);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const field = (key: keyof RegisterPatientInput) => (value: string) =>
    setForm((old) => ({ ...old, [key]: value }));
  const submit = async () => {
    const validationError = validateRegistration(form);
    if (validationError) return setError(validationError);
    setBusy(true);
    setError("");
    try {
      const email = await signUp({ ...form, email: form.email.trim().toLowerCase() });
      router.replace({ pathname: '/(public)/verify-email', params: { email } });
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No se pudo completar el registro.",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen variant="auth">
      <AppHeader
        title="Crear cuenta"
        subtitle="Completa tus datos para registrarte como paciente."
        onBack={() => router.back()}
      />
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Section title="Datos personales" icon="account-outline">
        <Field
          label="Nombres completos"
          icon="account-outline"
          value={form.nombres}
          onChangeText={(value) => field("nombres")(sanitize.nombre(value))}
          maxLength={FIELD_LIMITS.nombre}
          autoComplete="name"
        />
        <Field
          label="Cédula"
          icon="card-account-details-outline"
          keyboardType="number-pad"
          value={form.cedula}
          onChangeText={(value) => field("cedula")(sanitize.digitos(FIELD_LIMITS.cedula)(value))}
          maxLength={FIELD_LIMITS.cedula}
        />
        <DateField
          label="Fecha de nacimiento"
          value={form.fecha_nacimiento}
          onChange={field("fecha_nacimiento")}
        />
      </Section>
      <Section title="Contacto" icon="phone-outline">
        <Field
          label="Correo"
          icon="email-outline"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          value={form.email}
          onChangeText={field("email")}
          maxLength={FIELD_LIMITS.email}
        />
        <Field
          label="Teléfono"
          icon="phone-outline"
          keyboardType="number-pad"
          autoComplete="tel"
          value={form.telefono}
          onChangeText={(value) => field("telefono")(sanitize.digitos(FIELD_LIMITS.telefono)(value))}
          maxLength={FIELD_LIMITS.telefono}
        />
        <Field
          label="Dirección"
          icon="map-marker-outline"
          value={form.direccion}
          onChangeText={field("direccion")}
          maxLength={FIELD_LIMITS.direccion}
        />
      </Section>
      <Section title="Seguridad" icon="shield-lock-outline">
        <PasswordField
          label="Contraseña"
          value={form.password}
          onChangeText={field("password")}
          autoComplete="new-password"
        />
        <PasswordField
          label="Confirmar contraseña"
          value={form.password_confirmation}
          onChangeText={field("password_confirmation")}
          autoComplete="new-password"
        />
      </Section>
      <Button
        title="Registrarme"
        icon="account-check-outline"
        loading={busy}
        onPress={() => void submit()}
      />
    </Screen>
  );
}
