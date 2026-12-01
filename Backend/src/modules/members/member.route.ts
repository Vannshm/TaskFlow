import express from 'express'
const route = express.Router()

import { authMiddleware } from '../../middleware/auth.middleware';
import { GetMembers, UpdateMember, DeleteMember } from './member.controller';

route.get('/projects/:projectId/members',authMiddleware,GetMembers);
route.patch('/projects/:projectId/members/:memberId',authMiddleware,UpdateMember);
route.delete('/projects/:projectId/members/:memberId',authMiddleware,DeleteMember);


export default route;