import { GetSeamUsecase } from './application/usecases/GetSeamUsecase.mjs';
import { InstallAiTeamUsecase } from './application/usecases/InstallAiTeamUsecase.mjs';
import { ResolveRoleUsecase } from './application/usecases/ResolveRoleUsecase.mjs';
import { WriteSeamUsecase } from './application/usecases/WriteSeamUsecase.mjs';
import { FsSeamStore } from './infrastructure/driven/FsSeamStore.mjs';
import { FsTeamRoleStore } from './infrastructure/driven/FsTeamRoleStore.mjs';

export function composedUsecases(root) {
  const teamRoles = new FsTeamRoleStore(root);
  const seams = new FsSeamStore(root);
  return {
    resolveRole: new ResolveRoleUsecase({ teamRoles }),
    getSeam: new GetSeamUsecase({ seams }),
    installAiTeam: new InstallAiTeamUsecase({ teamRoles }),
    writeSeam: new WriteSeamUsecase({ seams }),
  };
}
