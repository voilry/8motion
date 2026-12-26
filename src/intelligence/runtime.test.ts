const mockOrtRequired = jest.fn();

jest.mock('onnxruntime-react-native', () => {
  mockOrtRequired();
  return {
    InferenceSession: { create: jest.fn() },
    Tensor: jest.fn(),
  };
});

jest.mock('expo-file-system', () => ({
  File: class File {
    async text(): Promise<string> {
      return '';
    }
  },
}));

jest.mock('./nativeAssets', () => ({
  prepareBundledModel: jest.fn(),
}));

describe('native intelligence runtime', () => {
  it('does not initialize ONNX Runtime when the module is imported', () => {
    mockOrtRequired.mockClear();
    jest.isolateModules(() => {
      // Importing boot-time code must not call the native ORT binding install.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./runtime');
    });
    expect(mockOrtRequired).not.toHaveBeenCalled();
  });
});
