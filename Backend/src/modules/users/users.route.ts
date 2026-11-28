import express from 'express'
const route = express.Router()

import { CurrentUser, } from '../auth/auth.controller' 
import { UserUpdate, UpdatePass, SearchUser, UploadAvatar, RemoveAvatar } from './users.controller'
import { authMiddleware } from '../../middleware/auth.middleware'

route.get('/me',authMiddleware,CurrentUser)
route.patch('/me',authMiddleware,UserUpdate)
route.put('/me/avatar',authMiddleware,express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '5mb' }),UploadAvatar)
route.delete('/me/avatar',authMiddleware,RemoveAvatar)
route.patch('/me/password',authMiddleware,UpdatePass)
route.get('/search',authMiddleware,SearchUser)


export default route