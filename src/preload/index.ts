import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('anvil', { placeholder: true });
