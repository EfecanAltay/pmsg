import { Input } from '@pmsg/piko-ui';
import type { ModalConfig } from '@pmsg/piko-ui';

export interface RegisterFormValues {
  email: string;
  username: string;
  name: string;
  password: string;
}

export function createRegisterModal(
  onRegister: (values: RegisterFormValues) => Promise<void>,
): ModalConfig {
  let email = '';
  let username = '';
  let name = '';
  let password = '';

  function RegisterFields() {
    return (
      <>
        <Input
          label="E-posta adresi"
          name="email"
          type="email"
          placeholder="ornek@piko.im"
          required
          onChange={(e) => {
            email = e.target.value;
          }}
        />
        <Input
          label="Kullanıcı adı"
          name="username"
          placeholder="efe_altay"
          minLength={3}
          maxLength={32}
          required
          onChange={(e) => {
            username = e.target.value;
          }}
        />
        <Input
          label="Görünen ad"
          name="name"
          placeholder="Efe Altay"
          maxLength={40}
          required
          onChange={(e) => {
            name = e.target.value;
          }}
        />
        <Input
          label="Şifre (en az 6 karakter)"
          name="password"
          type="password"
          minLength={6}
          maxLength={128}
          required
          onChange={(e) => {
            password = e.target.value;
          }}
        />
      </>
    );
  }

  return {
    title: 'Yeni Piko Hesabı Oluştur',
    submitLabel: 'Hesap Oluştur',
    content: <RegisterFields />,
    onSubmit: async () => {
      await onRegister({
        email: email.trim(),
        username: username.trim(),
        name: name.trim(),
        password,
      });
    },
  };
}
