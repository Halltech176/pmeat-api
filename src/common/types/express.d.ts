import { IUser } from '../../modules/users/user.dto';
import { CurrentUserRole } from '../guards/role.guard';
import { RoleName } from '../constants/app.constants';
declare global {
  namespace Express {
    interface Request {
      currentUser?: IUser;
      currentUserRole?: RoleName;
      currentUserRoles?: CurrentUserRole[];
      currentUserRoleNames?: RoleName[];
      correlationId: string;
      startTime: number;
    }
  }
}
export {};
