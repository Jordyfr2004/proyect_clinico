import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Login from '../login';
import Register from '../register';
import { validateLogin, validateRegistration } from '@/features/auth/validation';
import { FIELD_MESSAGES, sanitize } from '@/validation/fieldRules';

const mockSignIn = jest.fn();
const mockSignUp = jest.fn();
jest.mock('@/features/auth/auth-context', () => ({ useAuth: () => ({ signIn: mockSignIn, signUp: mockSignUp }) }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() } }));

const metrics = { frame: { x: 0, y: 0, width: 360, height: 720 }, insets: { top: 24, left: 0, right: 0, bottom: 24 } };
const renderScreen = (element: React.ReactElement) => render(<SafeAreaProvider initialMetrics={metrics}>{element}</SafeAreaProvider>);

const valid = { nombres: 'Ana Pérez', cedula: '1312345678', email: 'ana@example.com', telefono: '0991234567', direccion: 'Manta', fecha_nacimiento: '1990-01-01', password: 'password123', password_confirmation: 'password123' };

beforeEach(() => jest.clearAllMocks());

describe('reglas de los campos del paciente', () => {
  test('accepts a valid registration and a 7-digit landline', () => {
    expect(validateRegistration(valid)).toBeNull();
    expect(validateRegistration({ ...valid, telefono: '2345678' })).toBeNull();
  });

  test.each([
    ['nombres', 'Ana 123', FIELD_MESSAGES.nombre],
    ['nombres', 'Al', FIELD_MESSAGES.nombreLongitud],
    ['nombres', 'a'.repeat(101), FIELD_MESSAGES.nombreLongitud],
    ['cedula', '131234567', FIELD_MESSAGES.cedula],
    ['cedula', '13123456789', FIELD_MESSAGES.cedula],
    ['cedula', '13123A5678', FIELD_MESSAGES.cedula],
    ['telefono', '09912abc67', FIELD_MESSAGES.telefono],
    ['telefono', '12345', FIELD_MESSAGES.telefono],
    ['direccion', 'a'.repeat(256), FIELD_MESSAGES.direccion],
  ])('rejects %s = %p', (field, value, message) => {
    expect(validateRegistration({ ...valid, [field]: value })).toBe(message);
  });

  test('login requires a 10-digit cédula', () => {
    expect(validateLogin('', '')).toBe('Ingresa tu cédula y contraseña.');
    expect(validateLogin('12345', 'clave')).toBe(FIELD_MESSAGES.cedula);
    expect(validateLogin('1312345678', 'clave')).toBeNull();
  });

  test('sanitizers drop what each field does not allow', () => {
    expect(sanitize.nombre('José 2 Pérez!')).toBe('José Pérez');
    expect(sanitize.digitos(10)('131-234-5678 99')).toBe('1312345678');
  });
});

describe('pantallas', () => {
  test('registration fields do not accept letters in cédula or phone, nor numbers in the name', () => {
    renderScreen(<Register />);
    fireEvent.changeText(screen.getByLabelText('Nombres completos'), 'Ana 9 Pérez#');
    fireEvent.changeText(screen.getByLabelText('Cédula'), '13a12b345678999');
    fireEvent.changeText(screen.getByLabelText('Teléfono'), '099-abc-1234567');
    expect(screen.getByLabelText('Nombres completos').props.value).toBe('Ana Pérez');
    expect(screen.getByLabelText('Cédula').props.value).toBe('1312345678');
    expect(screen.getByLabelText('Teléfono').props.value).toBe('0991234567');
    expect(screen.getByLabelText('Cédula').props.maxLength).toBe(10);
    expect(screen.getByLabelText('Teléfono').props.keyboardType).toBe('number-pad');
  });

  test('login keeps only digits in the cédula and blocks an incomplete one before calling the server', () => {
    renderScreen(<Login />);
    fireEvent.changeText(screen.getByLabelText('Cédula'), "13 12' OR 1=1");
    expect(screen.getByLabelText('Cédula').props.value).toBe('131211');
    fireEvent.changeText(screen.getByLabelText('Contraseña'), 'clave-123');
    fireEvent.press(screen.getByRole('button', { name: 'Ingresar' }));
    expect(screen.getByText(FIELD_MESSAGES.cedula)).toBeTruthy();
    expect(mockSignIn).not.toHaveBeenCalled();
  });
});
